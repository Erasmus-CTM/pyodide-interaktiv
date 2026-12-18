// The page's readiness with ctm-libs' real CTMWorker and a fake Worker
// (step-3 design §18.5, D2): Run buttons, the status line and the startup
// cells follow the second stage; a failed second stage offers Retry and the
// cells run without it; MPLBACKEND reaches the worker; a restart during the
// second stage ends a waiting run (B1); after a restart Run waits for the new
// start, and an interrupted startup run does not go on in the new worker (S3);
// a restart during Retry is no failure.
// The same in a browser with real Pyodide: ctm-libs' tests/browser/worker.mjs
// (the worker) and the umbrella's browser gate (the page).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const ext = path.join(__dirname, '../_extensions/pyodide-interaktiv');
const libs = process.env.CTM_LIBS_EXTENSION || path.join(__dirname, '../_extensions/ctm-libs');
const tick = () => new Promise(resolve => setImmediate(resolve));
const settle = async (promise, ms = 200) => Promise.race([promise.then(() => 'resolved', error => error),
  new Promise(resolve => setTimeout(() => resolve('pending'), ms))]);

const CELLS = [
  {id: 1, code: 'print(6 * 7)', options: {context: 'interactive'}},
  {id: 2, code: 'print("OUT", SETUP_VALUE)', options: {context: 'output'}},
  {id: 3, code: 'SETUP_VALUE = 5', options: {context: 'setup'}},
  {id: 4, code: 'print("LATER")', options: {context: 'output'}},
];

// A page as qpyodide.lua writes it: the settings, ctm-libs' catalogue and
// worker, then this extension's modules in their order.
function page({cells = CELLS, isolated = false, preloadPackages = true, pageList = null, pageGroups = null, packages = [''], coiOutcome = 'unavailable', initialUI = Promise.resolve(), stopAfter = 20, keys = null, loader} = {}) {
  const dom = new JSDOM('<header id="title-block-header"></header><main>'
    + cells.map(cell => `<div id="qpyodide-insertion-location-${cell.id}"></div>`).join('') + '</main>',
  {url: 'https://course.invalid/page.html', runScripts: 'outside-only'});
  const w = dom.window;
  // The scripts run once the page is parsed (the worker then needs no wait for the page's package list).
  Object.defineProperty(w.document, 'readyState', {get: () => 'complete'});
  // The page's list of Pyodide packages (ctm.python, written at render time).
  if (pageList) {
    const list = w.document.createElement('script');
    list.type = 'application/json'; list.id = 'ctm-python-preload';
    list.textContent = JSON.stringify({v: 1, release: '0.28.3', packages: pageList, ...(pageGroups ? {groups: pageGroups} : {})});
    w.document.body.appendChild(list);
  }
  const workers = [];
  class FakeWorker {
    constructor(url, options) { this.options = options; this.posted = []; this.terminated = false; workers.push(this); }
    postMessage(message) {
      this.posted.push(message);
      if (['beginOperation','endOperation','prepareCell','setInterrupt','setInputBuffers'].includes(message.type)) queueMicrotask(() => this.reply({type:'result',id:message.id,value:true}));
    }
    terminate() { this.terminated = true; }
    reply(data) { this.onmessage({data}); }
    // Answers the n-th command of a type (default: the last one).
    answer(type, value = true, n = -1) {
      const message = this.posted.filter(m => m.type === type).at(n);
      assert.ok(message, 'no ' + type + ' was sent');
      this.reply({type: 'result', id: message.id, value});
    }
  }
  w.Worker = FakeWorker;
  w.URL.createObjectURL = () => 'blob:worker';
  w.URL.revokeObjectURL = () => {};
  w.crossOriginIsolated = isolated;
  w.qpyodideCoiOutcome = coiOutcome;
  w.eval(fs.readFileSync(path.join(libs, 'runtime/pyodide-runtime.js'), 'utf8'));
  w.MathExerciseRuntime.whenInitialUIReady = () => initialUI;
  w.console = {log() {}, warn() {}, error() {}, info() {}};
  // The settings script (qpyodide-document-settings.js, rendered).
  Object.assign(w, {
    qpyodideInstallPythonPackagesList: packages, qpyodideSetupPythonPackages: !packages.includes(''), qpyodideShowStartupMessage: true,
    qpyodidePreloadPackages: preloadPackages, qpyodideStopAfter: stopAfter,
    qpyodideCustomizedPyodideOptions: {indexURL: 'https://cdn.example/pyodide/v0.28.3/full/', env: {HOME: '/home/pyodide'}},
    qpyodideCanvasBackend: 'webagg', qpyodideLang: 'en', qpyodideCellDetails: cells,
    qpyodideFeedbackOptions: {enabled: false, storage: 'session', hints: true, uiLanguage: 'en'},
    qpyodideLocalStorageOptions: {enabled: false, epoch: ''},
  });
  for (const file of ['locales/ctm-locale.js', 'locales/common.js', 'locales/pyodide-interaktiv.js', 'locales/ui.js', 'ui/ctm-copy.js', 'runtime/pyodide-worker.js']) w.eval(fs.readFileSync(path.join(libs, file), 'utf8'));
  for (const file of ['qpyodide-locale.js', 'qpyodide-document-status.js', 'qpyodide-worker-plugin.js', 'qpyodide-document-engine-initialization.js']) w.eval(fs.readFileSync(path.join(ext, file), 'utf8'));
  w.eval(fs.readFileSync(path.join(ext, 'qpyodide-cell-classes.js'), 'utf8') + '\nglobalThis.EditorUnitForTests = EditorUnit; globalThis.storedUnitsForTests = qpyodideStorageUnits;');
  // Everything but Monaco's editor is the real code.
  if (keys || loader !== undefined) {
    w.require = loader === undefined ? (_, ready) => ready ? ready() : {} : loader;
    w.MathExerciseRuntime.trackInitialUI = promise => promise;
    w.CTMLayout = {fitEditor() {}};
    w.monaco = {KeyMod: {Shift: 1, CtrlCmd: 2}, KeyCode: {Enter: 4}, editor: {
      EndOfLineSequence: {LF: 0}, setTheme() {},
      create: (_, {value}) => ({
        getValue: () => value,
        getModel: () => ({setEOL() {}, getValueInRange: () => 'print(7)'}),
        getSelection() {}, onDidChangeModelContent() {},
        onDidFocusEditorText(fn) { this.focus = fn; },
        addCommand(key, run) { keys[key] = run; }
      })
    }};
  } else w.EditorUnitForTests.prototype.initMonaco = function () {
    let code = this.code;
    this.editor = {getValue: () => code, setValue: value => { code = value; }, __qpyodideinitialCode: code};
  };
  w.eval(fs.readFileSync(path.join(ext, 'qpyodide-cell-initialization.js'), 'utf8'));
  const runButtons = () => [...w.document.querySelectorAll('.qpyodide-button-run')];
  const status = () => w.document.getElementById('qpyodide-status-message-text').textContent.trim();
  const runCells = worker => worker.posted.filter(m => m.type === 'runCell').map(m => m.code);
  // Stage 1 of worker n: the answer to init.
  const stage1 = async n => { workers[n].answer('init'); await tick(); await tick(); };
  return {w, workers, runButtons, status, runCells, stage1, units: () => w.qpyodideCellContainer.cells};
}
// Answers every runCell a worker has been sent and not yet answered.
function answerRuns(worker, answered = new Set()) {
  for (const message of worker.posted.filter(m => m.type === 'runCell' && !answered.has(m.id))) {
    answered.add(message.id);
    worker.reply({type: 'result', id: message.id, value: {entries: [{type: 'stdout', message: 'ran ' + message.code}], images: []}});
  }
  return answered;
}
async function drain(worker, rounds = 8) {
  const answered = new Set();
  for (let i = 0; i < rounds; i++) { answerRuns(worker, answered); await tick(); }
}

test('the ready state follows stage 2: Run, the status line and the startup cells; MPLBACKEND reaches the worker', async () => {
  const p = page();
  const [worker] = p.workers;
  const init = worker.posted.find(m => m.type === 'init');
  assert.deepEqual({...init.config.env}, {HOME: '/home/pyodide', MPLBACKEND: 'AGG'});
  assert.deepEqual([...init.config.background.packages], ['pyodide_http', 'micropip', 'matplotlib']);
  await p.stage1(0);
  // Stage 1 done: other components' checks may run, this extension's cells not yet.
  assert.ok(p.w.mainPyodide, 'the proxy is published after stage 1');
  assert.equal(p.w.qpyodideCellsReady, false);
  assert.ok(p.runButtons().every(button => button.disabled), 'Run waits for stage 2');
  assert.deepEqual(p.runCells(worker), [], 'no startup cell before stage 2');
  let ready = 0;
  p.w.addEventListener('qpyodide-cells-ready', () => ready++);
  worker.reply({type: 'setup', ok: true});
  await tick();
  assert.equal(p.w.qpyodideCellsReady, true);
  assert.equal(ready, 1);
  assert.equal(p.status(), p.w.QP_L.engineReady);
  assert.ok(p.runButtons().every(button => !button.disabled));
  await drain(worker);
  assert.deepEqual(p.runCells(worker), ['SETUP_VALUE = 5', 'print("OUT", SETUP_VALUE)', 'print("LATER")'], 'setup cells first, once');
  p.w.close();
});

test('a failed stage 2: the status line names the effect and offers Retry; the cells run; Retry asks the worker again', async () => {
  const p = page();
  const [worker] = p.workers;
  await p.stage1(0);
  worker.reply({type: 'setup', ok: false, message: 'matplotlib: HTTP 404'});
  await tick();
  assert.equal(p.w.qpyodideCellsReady, true, 'cells run without the extra packages');
  assert.ok(p.runButtons().every(button => !button.disabled));
  const failed = p.w.QP_L.setupFailed('matplotlib: HTTP 404');
  assert.equal(p.status(), failed + ' ' + p.w.QP_L.setupRetry);
  await drain(worker);
  assert.equal(p.runCells(worker).length, 3, 'the startup cells ran');
  const retry = p.w.document.querySelector('.qpyodide-button-retry');
  assert.ok(retry, 'a Retry button');
  retry.focus();
  retry.click();
  assert.equal(p.w.document.activeElement, p.w.qpyodideStartupMessage);
  assert.equal(worker.posted.at(-1).type, 'setupRetry');
  assert.equal(p.status(), p.w.QP_L.workerInitPackages);
  worker.reply({type: 'setup', ok: false, message: 'again'});
  await tick();
  assert.equal(p.status(), p.w.QP_L.setupFailed('again') + ' ' + p.w.QP_L.setupRetry, 'a second failure offers Retry again');
  assert.equal(p.w.document.activeElement, p.w.qpyodideStartupMessage);
  p.w.document.querySelector('.qpyodide-button-retry').click();
  worker.reply({type: 'setup', ok: true});
  await tick();
  assert.equal(p.status(), p.w.QP_L.engineReady);
  p.w.close();
});

test('B1: Stop on a run that waits for stage 2 ends it; the next start\'s Run works', async () => {
  const p = page({cells: [CELLS[0], {id: 5, code: 'print(1)', options: {context: 'interactive'}}]});
  await p.stage1(0);
  // A run during stage 2 (the button is disabled; a run from code, as a
  // startup cell or an older page would do) waits for stage 2.
  const [unit] = p.units()[0].units;
  const run = unit.runCode(unit.getCode());
  await tick();
  assert.equal(unit.runButton.textContent.trim(), 'Stop');
  assert.deepEqual(p.runCells(p.workers[0]), []);
  unit.runButton.click();                       // Stop without isolation: a restart
  const text = await Promise.race([run, new Promise(resolve => setTimeout(() => resolve('still waiting'), 500))]);
  assert.equal(text, p.w.QP_L.abortedRestart, 'the run ends with the restart');
  assert.match(unit.outputCodeDiv.textContent, /Python was restarted/);
  assert.equal(p.workers.length, 2);
  assert.equal(p.workers[0].posted.filter(m => m.type === 'runCell').length, 0, 'nothing sent to the old worker');
  // The second start: Run waits for its stage 2, then works.
  assert.ok(p.runButtons().every(button => button.disabled), 'Run waits for the new start');
  await p.stage1(1);
  assert.ok(p.runButtons().every(button => button.disabled), 'Run waits for the new stage 2');
  p.workers[1].reply({type: 'setup', ok: true});
  await tick();
  assert.ok(p.runButtons().every(button => !button.disabled));
  p.runButtons()[1].click();
  await tick(); await tick();
  assert.deepEqual(p.runCells(p.workers[1]), ['print(1)'], 'a click reaches the new worker');
  p.w.close();
});

test('input names the field, waits for text composition and keeps the keyboard position', async t => {
  const p = page({cells: [CELLS[0]], isolated: true});
  t.after(() => p.w.close());
  const [worker] = p.workers;
  await p.stage1(0);
  worker.reply({type: 'setup', ok: true});
  await tick();
  const sent = [];
  p.w.mainPyodide.provideInput = value => sent.push(value);
  p.runButtons()[0].click();
  await tick();
  const operationID = worker.posted.find(m => m.type === 'beginOperation').operationID;
  const {document, KeyboardEvent} = p.w;
  for (const prompt of ['Your name: ', '']) {
    worker.reply({type: 'inputRequired', operationID, prompt});
    const field = document.querySelector('.qpyodide-terminal-input');
    assert.equal(field.getAttribute('aria-label'), prompt.trim() || 'Python input()');
    assert.equal(document.activeElement, field);
    field.value = '東京';
    for (const composition of [{isComposing: true}, {keyCode: 229}]) {
      field.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', ...composition}));
      assert.equal(document.activeElement, field);
    }
    field.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    assert.ok(document.activeElement.matches('.qpyodide-input-echo'));
  }
  assert.deepEqual(sent, ['東京', '東京']);
  worker.answer('runCell', {entries: [], images: []});
  await tick();
});

test('isolated Stop ends a run waiting on Retry without cancelling the package load', async t => {
  const p = page({cells: [CELLS[0]], isolated: true});
  t.after(() => p.w.close());
  const [worker] = p.workers;
  await p.stage1(0);
  assert.ok(p.w.mainPyodide.interruptBuffer);
  worker.reply({type: 'setup', ok: false, message: 'offline'});
  await tick();
  p.w.document.querySelector('.qpyodide-button-retry').click();
  const [run] = p.runButtons();
  run.click();
  await tick();
  assert.equal(run.textContent.trim(), 'Stop');
  run.click();
  await tick();
  assert.match(run.textContent, /Run code/);
  assert.match(p.units()[0].primaryUnit.outputCodeDiv.textContent, /Stopped/);
  worker.reply({type: 'setup', ok: true});
  await tick();
  assert.deepEqual(p.runCells(worker), []);
  assert.equal(p.workers.length, 1);
  run.click();
  await drain(worker);
  assert.deepEqual(p.runCells(worker), [CELLS[0].code]);
});

test('Stop during preparation never sends the stopped code to Python', async t => {
  const p = page({cells: [CELLS[0]], isolated: true});
  t.after(() => p.w.close());
  const [worker] = p.workers;
  await p.stage1(0);
  worker.reply({type: 'setup', ok: true});
  await tick();
  let prepared;
  p.w.mainPyodide.prepareCell = () => new Promise(resolve => { prepared = resolve; });
  const [run] = p.runButtons();
  run.click();
  await tick();
  run.click();
  prepared();
  await tick();
  assert.deepEqual(p.runCells(worker), []);
  assert.match(run.textContent, /Run code/);
});

test('stopping a setup cell while it loads a missing package prevents its automatic rerun', async t => {
  const p = page({cells: [CELLS[2]], isolated: true, preloadPackages: 'auto'});
  t.after(() => p.w.close());
  const [worker] = p.workers;
  await p.stage1(0);
  worker.reply({type: 'setup', ok: true});
  await tick();
  const stopped = p.w.MathExerciseRuntime.stop('Stopped.');
  worker.answer('runCell', {entries: [], images: [], loaded: 'matplotlib'});
  await tick();
  assert.deepEqual(p.runCells(worker), [CELLS[2].code]);
  await stopped;
});

test('S3: after a restart Run stays disabled until the new start is ready, also when a running cell ends', async () => {
  const p = page({cells: [CELLS[0], {id: 5, code: 'while True: pass', options: {context: 'interactive'}}]});
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick();
  // A check's stop() restarts the worker while no cell runs.
  p.w.mainPyodide.restart('Stopped by a check.');
  await tick();
  assert.equal(p.w.qpyodideCellsReady, false);
  assert.ok(p.runButtons().every(button => button.disabled), 'disabled after a restart');
  await p.stage1(1);
  p.workers[1].reply({type: 'setup', ok: true});
  await tick();
  assert.ok(p.runButtons().every(button => !button.disabled));
  // Stop on a running cell: its run ends, and the buttons wait for the third start.
  const [, cell] = p.units();
  const unit = cell.units[0];
  const run = unit.runCode(unit.getCode());
  await tick(); await tick();
  assert.deepEqual(p.runCells(p.workers[1]).at(-1), 'while True: pass');
  unit.runButton.click();
  await run;
  assert.ok(p.runButtons().every(button => button.disabled), 'the ended run does not enable Run before the new start');
  assert.equal(unit.runButton.textContent.trim(), p.w.QP_L.runLoading);
  await p.stage1(2);
  p.workers[2].reply({type: 'setup', ok: true});
  await tick();
  assert.ok(p.runButtons().every(button => !button.disabled));
  assert.equal(p.status(), p.w.QP_L.engineReady);
  p.w.close();
});

test('S3: a restart during the startup cells stops that run; the new start runs them from the setup cells on, once', async () => {
  const p = page();
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick(); await tick();
  // The setup cell is answered; the first output cell is running.
  p.workers[0].answer('runCell', {entries: [], images: []}, 0);
  await tick(); await tick(); await tick();
  assert.deepEqual(p.runCells(p.workers[0]), ['SETUP_VALUE = 5', 'print("OUT", SETUP_VALUE)']);
  p.w.mainPyodide.restart('Stopped by a check.');
  await tick(); await tick();
  assert.deepEqual(p.runCells(p.workers[1]), [], 'the old startup run does not go on in the new worker');
  await p.stage1(1);
  assert.deepEqual(p.runCells(p.workers[1]), [], 'nor before the new stage 2');
  p.workers[1].reply({type: 'setup', ok: true});
  await drain(p.workers[1]);
  assert.deepEqual(p.runCells(p.workers[1]), ['SETUP_VALUE = 5', 'print("OUT", SETUP_VALUE)', 'print("LATER")']);
  assert.equal(p.status(), p.w.QP_L.engineReady);
  p.w.close();
});

test('a restart before stage 2 ends: no failure in the status line, and the startup cells run once, for the new start', async () => {
  const p = page();
  await p.stage1(0);
  p.w.mainPyodide.restart('Stopped by a check.');
  await tick(); await tick();
  assert.doesNotMatch(p.status(), /🟠|🔴/, 'a restart is no failure: ' + p.status());
  assert.equal(p.w.document.querySelector('.qpyodide-button-retry'), null);
  await p.stage1(1);
  p.workers[1].reply({type: 'setup', ok: true});
  await drain(p.workers[1]);
  assert.deepEqual(p.runCells(p.workers[1]), ['SETUP_VALUE = 5', 'print("OUT", SETUP_VALUE)', 'print("LATER")'], 'once');
  assert.deepEqual(p.runCells(p.workers[0]), []);
  p.w.close();
});

test('S3: a restart during an autorun cell stops the startup run after it; the new start runs every startup cell in order', async () => {
  // runCode ends without throwing when the restart rejects its call, so the
  // old startup run must notice the restart itself.
  const p = page({cells: [
    {id: 1, code: 'SETUP_VALUE = 5', options: {context: 'setup'}},
    {id: 2, code: 'print("A")', options: {context: 'interactive', autorun: 'true'}},
    {id: 3, code: 'print("B")', options: {context: 'interactive', autorun: 'true'}},
  ]});
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick(); await tick();
  p.workers[0].answer('runCell', {entries: [], images: []}, 0);
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(p.runCells(p.workers[0]), ['SETUP_VALUE = 5', 'print("A")']);
  p.w.mainPyodide.restart('Stopped by a check.');
  for (let i = 0; i < 4; i++) await tick();
  await p.stage1(1);
  p.workers[1].reply({type: 'setup', ok: true});
  await drain(p.workers[1], 12);
  assert.deepEqual(p.runCells(p.workers[1]), ['SETUP_VALUE = 5', 'print("A")', 'print("B")']);
  assert.ok(p.runButtons().every(button => !button.disabled), 'Run is free again');
  p.w.close();
});

test('a restart during Retry is no failure: no orange text, no Retry; the new start becomes ready', async () => {
  const p = page();
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: false, message: 'matplotlib: HTTP 404'});
  await tick();
  p.w.document.querySelector('.qpyodide-button-retry').click();
  assert.equal(p.workers[0].posted.at(-1).type, 'setupRetry');
  assert.equal(p.status(), p.w.QP_L.workerInitPackages);
  // A check's stop() while Retry is under way: the retried stage 2 rejects
  // with error.restarted.
  p.w.mainPyodide.restart('Stopped by a check.');
  for (let i = 0; i < 4; i++) await tick();
  assert.doesNotMatch(p.status(), /🟠|🔴/, 'a restart is no failure: ' + p.status());
  assert.equal(p.w.document.querySelector('.qpyodide-button-retry'), null, 'no Retry');
  assert.ok(p.runButtons().every(button => button.disabled), 'Run waits for the new start');
  await p.stage1(1);
  p.workers[1].reply({type: 'setup', ok: true});
  await tick();
  assert.equal(p.status(), p.w.QP_L.engineReady);
  assert.ok(p.runButtons().every(button => !button.disabled));
  p.w.close();
});

test('B1 (set review): a Run clicked as soon as Run is enabled waits for the setup cells; it says so meanwhile', async () => {
  // Two setup cells, the second defines what the interactive cell uses.
  const p = page({cells: [
    {id: 1, code: 'A = 1', options: {context: 'setup'}},
    {id: 2, code: 'B = A + 1', options: {context: 'setup'}},
    {id: 3, code: 'print(B)', options: {context: 'interactive'}},
  ]});
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick(); await tick();
  assert.deepEqual(p.runCells(p.workers[0]), ['A = 1'], 'the first setup cell runs');
  const button = p.runButtons()[0];
  assert.equal(button.disabled, false, 'Run is enabled with the cells');
  assert.equal(p.w.qpyodideStartupPhaseDone, false);
  button.click();
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(p.runCells(p.workers[0]), ['A = 1'], 'the Run waits: nothing between the setup cells');
  assert.equal(button.textContent.trim(), p.w.QP_L.runLoading.replace(/<[^>]*>/g, '').trim(), 'the button says it waits');
  p.workers[0].answer('runCell', {entries: [], images: []}, 0);
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(p.runCells(p.workers[0]), ['A = 1', 'B = A + 1']);
  p.workers[0].answer('runCell', {entries: [], images: []}, 1);
  for (let i = 0; i < 6; i++) await tick();
  assert.deepEqual(p.runCells(p.workers[0]), ['A = 1', 'B = A + 1', 'print(B)'], 'then the Run');
  assert.equal(p.w.qpyodideStartupPhaseDone, true);
  p.workers[0].answer('runCell', {entries: [{type: 'stdout', message: '2'}], images: []}, 2);
  for (let i = 0; i < 4; i++) await tick();
  assert.ok(p.runButtons().every(b => !b.disabled), 'Run is free again');
  p.w.close();
});

test('S9 (set review): Runs clicked on two cells during the setup cells both run after them, in click order; each button shows it waits', async () => {
  const p = page({cells: [
    {id: 1, code: 'A = 1', options: {context: 'setup'}},
    {id: 2, code: 'B = A + 1', options: {context: 'setup'}},
    {id: 3, code: 'print("first", B)', options: {context: 'interactive'}},
    {id: 4, code: 'print("second", B)', options: {context: 'interactive'}},
  ]});
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick(); await tick();
  const [first, second] = p.runButtons();
  // The second cell is clicked first: click order, not page order.
  second.click();
  await tick();
  first.click();
  await tick();
  const waiting = p.w.QP_L.runLoading.replace(/<[^>]*>/g, '').trim();
  assert.deepEqual([first.textContent.trim(), second.textContent.trim()], [waiting, waiting], 'both buttons say they wait');
  assert.ok(first.disabled && second.disabled);
  const answered = new Set();
  for (let round = 0; round < 12; round++) { answerRuns(p.workers[0], answered); for (let i = 0; i < 4; i++) await tick(); }
  assert.deepEqual(p.runCells(p.workers[0]), ['A = 1', 'B = A + 1', 'print("second", B)', 'print("first", B)'], 'no click is lost');
  assert.ok(p.runButtons().every(b => !b.disabled && b.textContent.trim() !== waiting), 'Run is free again');
  p.w.close();
});

for (const action of ['reset', 'delete page']) test(action + ' discards a queued Run before it can change notebook state', async t => {
  const p = page({cells: [CELLS[2], CELLS[0], {id: 5, code: 'print(SETUP_VALUE)', options: {context: 'interactive'}}]});
  t.after(() => p.w.close());
  const [worker] = p.workers;
  await p.stage1(0);
  worker.reply({type: 'setup', ok: true});
  await tick();
  const unit = p.units()[1].primaryUnit;
  unit.editor.setValue('SETUP_VALUE = 99');
  const [first, second] = p.runButtons();
  first.click();
  second.click();
  assert.equal(first.dataset.queued, '1');
  if (action === 'reset') {
    p.w.confirm = () => true;
    unit.resetButton.click();
  } else {
    // The page's storage adapter clears each affected unit through these methods.
    unit.invalidateFeedback();
    unit.resetEditorToOriginal();
  }
  await drain(worker);
  assert.deepEqual(p.runCells(worker), [CELLS[2].code, 'print(SETUP_VALUE)']);
  assert.equal(unit.outputCodeDiv.textContent, '');
  assert.ok(p.runButtons().every(button => !button.disabled && /Run code/.test(button.textContent)));
});

test('no-preload IDE keeps explicit packages and normal setup/restart readiness', async () => {
  const p = page({cells: [CELLS[0]], preloadPackages: false, packages: ['networkx']});
  const [worker] = p.workers;
  const init = worker.posted.find(m => m.type === 'init');
  assert.deepEqual({...init.config.background}, {});
  assert.deepEqual([...init.config.packages], ['networkx']);
  await p.stage1(0);
  assert.equal(p.w.qpyodideCellsReady, false, 'no readiness bypass');
  worker.reply({type: 'setup', ok: true});
  await tick();
  assert.equal(p.w.qpyodideCellsReady, true);
  assert.ok(p.runButtons().every(button => !button.disabled));
  const restarted = p.w.mainPyodide.restart();
  assert.equal(p.w.qpyodideCellsReady, false);
  assert.ok(p.runButtons().every(button => button.disabled));
  const again = p.workers[1];
  assert.deepEqual({...again.posted.find(m => m.type === 'init').config.background}, {});
  await p.stage1(1);
  again.reply({type: 'setup', ok: true});
  await restarted;
  await tick();
  assert.equal(p.w.qpyodideCellsReady, true);
  assert.ok(p.runButtons().every(button => !button.disabled));
  p.w.close();
});

test('first visit publishes a shared promise before COI, and interaction starts exactly one worker without awaiting UI', async()=>{
  const p=page({cells:[CELLS[0]],coiOutcome:'ready',initialUI:new Promise(()=>{})});
  assert.equal(p.workers.length,0); assert.equal(typeof p.w.qpyodideInstance.then,'function');
  assert.equal(p.w.qpyodideReady,p.w.qpyodideInstance);
  p.w.dispatchEvent(new p.w.Event('input')); await tick();
  assert.equal(p.workers.length,1); assert.deepEqual(p.runCells(p.workers[0]),[]);
  await p.stage1(0); p.workers[0].reply({type:'setup',ok:true}); await tick();
  assert.equal(p.w.qpyodideCellsReady,true); assert.deepEqual(p.runCells(p.workers[0]),[],'interactive learner cell never autoruns');
  p.w.close();
});

test('fatal worker error during package setup keeps Run disabled and reports engine failure',async()=>{
  const p=page({cells:[CELLS[0]]});await p.stage1(0);
  p.workers[0].onerror({message:'worker crashed'});await tick();
  assert.equal(p.w.qpyodideCellsReady,false);assert.ok(p.runButtons().every(b=>b.disabled));
  assert.match(p.status(),/worker crashed/);assert.equal(p.workers.length,1);p.w.close();
});


test('IDE stop-after starts after preparation and keeps the immediate Stop control', async () => {
  const p = page({cells:[{id:1,code:'while True: pass',options:{context:'interactive',autorun:false}}],preloadPackages:false,stopAfter:0.01});
  const worker=p.workers[0];
  await p.stage1(0);worker.reply({type:'setup',ok:true});await tick();
  p.runButtons()[0].click();await tick();await tick();
  assert.equal(p.runCells(worker).length,1);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.match(p.w.document.querySelector('.qpyodide-output-code-area').textContent,/Python is still running/);
  assert.match(p.runButtons()[0].textContent,/Stop/);
  worker.answer('runCell',{entries:[],images:[]});await tick();await tick();
  assert.doesNotMatch(p.w.document.querySelector('.qpyodide-output-code-area').textContent,/Python is still running/);
  p.w.close();
});

test('a missing Monaco loader keeps the failed editor blocked even when Python restarts', async t => {
  const p = page({cells: [CELLS[0]], loader: null});
  t.after(() => p.w.close());
  for (let i = 0; i < 2; i++) {
    if (i) p.w.mainPyodide.restart();
    await p.stage1(i);
    p.workers[i].reply({type: 'setup', ok: true});
    await tick();
    const unit = p.units()[0].primaryUnit;
    assert.match(p.status(), /editor could not be loaded/i);
    assert.match(unit.hostDiv.querySelector('[role=alert]').textContent, /reload/i);
    assert.doesNotMatch(unit.toolbarDiv.textContent, /Editable|Savable/);
    assert.ok(unit.runButton.disabled);
    unit.runButton.click();
    await tick();
    assert.deepEqual(p.runCells(p.workers[i]), []);
  }
});

test('a late Monaco failure replaces Ready and stays blocked when another editor runs', async t => {
  const callbacks = [];
  const p = page({cells: [CELLS[0], {id: 5, code: 'print(5)', options: {context: 'interactive'}}],
    loader: (_, ready, reject) => ready && callbacks.push({ready, reject})});
  t.after(() => p.w.close());
  callbacks[1].ready();
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick();
  const [waiting, working] = p.runButtons();
  assert.ok(waiting.disabled);
  assert.ok(!working.disabled);
  callbacks[0].reject(new Error('missing editor module'));
  await tick();
  assert.match(p.status(), /editor could not be loaded/i);
  working.click();
  await drain(p.workers[0]);
  assert.deepEqual(p.runCells(p.workers[0]), ['print(5)']);
  assert.ok(waiting.disabled);
  assert.ok(!working.disabled);
});

test('keyboard shortcuts during a failed startup leave both notebook cells usable after Retry', async t => {
  const keys = {};
  const p = page({keys, cells: [CELLS[0], {id: 5, code: 'print(1)', options: {context: 'interactive'}}]});
  t.after(() => p.w.close());
  const first = p.workers[0];
  const init = first.posted.find(m => m.type === 'init');
  first.reply({type: 'error', id: init.id, message: 'offline'});
  await tick();
  const [a, b] = p.units();
  const {KeyMod, KeyCode} = p.w.monaco;
  a.primaryUnit.editor.focus();
  keys[KeyMod.Shift | KeyCode.Enter]();
  keys[KeyMod.CtrlCmd | KeyCode.Enter]();
  await tick();
  assert.ok(p.runButtons().every(button => button.disabled));
  const retry = [...p.w.document.querySelectorAll('.ctm-python-status button')].find(b => b.textContent === 'Retry');
  retry.click();
  await p.stage1(1);
  const next = p.workers[1];
  next.reply({type: 'setup', ok: true});
  await drain(next);
  assert.deepEqual(p.runCells(next), []);
  b.primaryUnit.runButton.click();
  await drain(next);
  keys[KeyMod.Shift | KeyCode.Enter]();
  await drain(next);
  keys[KeyMod.CtrlCmd | KeyCode.Enter]();
  await drain(next);
  assert.deepEqual(p.runCells(next), ['print(1)', CELLS[0].code, 'print(7)']);
});

test('failed initial startup retries explicitly and keeps one status owner', async () => {
  const p=page({cells:[CELLS[0]],preloadPackages:false});
  const init=p.workers[0].posted.find(m=>m.type==='init');
  p.workers[0].reply({type:'error',id:init.id,message:'blocked startup'});await tick();await tick();
  assert.equal(p.w.qpyodideCellsReady,false);
  const retry=[...p.w.document.querySelectorAll('.ctm-python-status button')].find(b=>b.textContent==='Retry');
  assert.ok(retry&&!retry.hidden);retry.click();
  assert.equal(p.workers.length,2);
  await p.stage1(1);p.workers[1].reply({type:'setup',ok:true});await tick();await tick();
  assert.equal(p.w.qpyodideCellsReady,true);assert.ok(p.runButtons().every(b=>!b.disabled));
  assert.equal(p.w.document.querySelectorAll('.ctm-python-status').length,1);p.w.close();
});

test('fatal failure after Ready offers Retry and replays authored startup exactly once', async () => {
  const p=page({preloadPackages:false});await p.stage1(0);p.workers[0].reply({type:'setup',ok:true});await tick();await drain(p.workers[0]);
  p.workers[0].onerror({message:'fatal after Ready'});await tick();
  assert.equal(p.w.qpyodideCellsReady,false);assert.ok(p.runButtons().every(b=>b.disabled));
  const retry=[...p.w.document.querySelectorAll('.ctm-python-status button')].find(b=>b.textContent==='Retry');
  assert.ok(retry&&!retry.hidden);retry.click();assert.equal(p.workers.length,2);
  await p.stage1(1);p.workers[1].reply({type:'setup',ok:true});await tick();await drain(p.workers[1]);
  assert.deepEqual(p.runCells(p.workers[1]),['SETUP_VALUE = 5','print("OUT", SETUP_VALUE)','print("LATER")']);
  assert.equal(p.w.qpyodideCellsReady,true);assert.equal(p.w.document.querySelectorAll('.ctm-python-status').length,1);p.w.close();
});

test('fatal failure then replacement import failure can Retry again without replaying failed starts', async () => {
  const p=page({preloadPackages:false});await p.stage1(0);p.workers[0].reply({type:'setup',ok:true});await tick();await drain(p.workers[0]);
  const retry=()=>[...p.w.document.querySelectorAll('.ctm-python-status button')].find(b=>b.textContent==='Retry');
  p.workers[0].onerror({message:'fatal'});await tick();assert.equal(p.workers.length,1);
  retry().click();assert.equal(p.workers.length,2);
  const init=p.workers[1].posted.find(m=>m.type==='init');p.workers[1].reply({type:'error',id:init.id,message:'plugin import failed'});await tick();await tick();
  assert.ok(!retry().hidden);assert.equal(p.workers.length,2,'no automatic restart');
  retry().click();assert.equal(p.workers.length,3);
  await p.stage1(2);p.workers[2].reply({type:'setup',ok:true});await tick();await drain(p.workers[2]);
  assert.deepEqual(p.runCells(p.workers[1]),[],'failed replacement never ran authored code');
  assert.deepEqual(p.runCells(p.workers[2]),['SETUP_VALUE = 5','print("OUT", SETUP_VALUE)','print("LATER")']);
  assert.equal(p.w.qpyodideCellsReady,true);assert.equal(p.w.document.querySelectorAll('.ctm-python-status').length,1);p.w.close();
});

test('repeated initial failures remain explicitly retryable with one status owner', async () => {
 const p=page({cells:[CELLS[0]],preloadPackages:false});
 for(let n=0;n<2;n++){
  const init=p.workers[n].posted.find(m=>m.type==='init');p.workers[n].reply({type:'error',id:init.id,message:'initial failure '+n});await tick();await tick();
  assert.equal(p.workers.length,n+1);const retry=[...p.w.document.querySelectorAll('.ctm-python-status button')].find(b=>b.textContent==='Retry');assert.ok(retry&&!retry.hidden);retry.click();
 }
 await p.stage1(2);p.workers[2].reply({type:'setup',ok:true});await tick();await tick();assert.equal(p.w.qpyodideCellsReady,true);assert.equal(p.w.document.querySelectorAll('.ctm-python-status').length,1);p.w.close();
});

test('H1/M1: auto starts stage 2 with pyodide_http, micropip and this extension\'s own packages, the rest of the page\'s list is late; true keeps its three and false nothing, neither reads the list', () => {
  const background = options => {
    const p = page({cells: [CELLS[0]], pageList: ['numpy', 'scipy', 'sympy'], pageGroups: {'pyodide-interaktiv': ['numpy'], 'py-exercise': ['scipy']}, ...options});
    const init = p.workers[0].posted.find(m => m.type === 'init');
    p.w.close();
    return JSON.parse(JSON.stringify(init.config.background));
  };
  const run = 'import pyodide_http\npyodide_http.patch_all()';
  assert.deepEqual(background({preloadPackages: 'auto'}), {packages: ['pyodide_http', 'micropip'], run, optional: ['numpy'], late: ['scipy', 'sympy']}, 'Run waits for numpy only');
  assert.deepEqual(background({preloadPackages: true}), {packages: ['pyodide_http', 'micropip', 'matplotlib'], run}, 'true: the fixed set, the page list off');
  assert.deepEqual(background({preloadPackages: false}), {}, 'a plain Python IDE');
  assert.deepEqual(background({preloadPackages: undefined}), {packages: ['pyodide_http', 'micropip', 'matplotlib'], run}, 'settings of an older render mean true');
  const none = page({cells: [CELLS[0]], preloadPackages: 'auto'});
  assert.deepEqual(JSON.parse(JSON.stringify(none.workers[0].posted.find(m => m.type === 'init').config.background)), {packages: ['pyodide_http', 'micropip'], run}, 'no page list, nothing optional');
  none.w.close();
});

test('only auto passes the note for a package that had to be loaded late (the safety net) to the worker', async () => {
  for (const [mode, expected] of [['auto', 'late'], [true, null], [false, null]]) {
    const p = page({cells: [CELLS[0]], preloadPackages: mode});
    const [worker] = p.workers;
    await p.stage1(0); worker.reply({type: 'setup', ok: true}); await tick();
    p.runButtons()[0].click(); await tick(); await tick();
    const run = worker.posted.find(m => m.type === 'runCell');
    assert.ok(run, 'the cell ran for ' + mode);
    assert.equal(run.lateNote, expected === 'late' ? p.w.QP_L.lateLoaded : null, String(mode));
    p.w.close();
  }
});

test('L3: a cell without a Run button is run again, once, by the page when the safety net loaded a package; a cell with a Run button is not', async () => {
  const p = page({preloadPackages: 'auto'});
  const [worker] = p.workers;
  await p.stage1(0); worker.reply({type: 'setup', ok: true}); await tick();
  // Answer every run: the first run of the output cell 2 and the first run of the setup cell 3 report a package loaded.
  const seen = new Map();
  const answerAll = () => {
    for (const message of worker.posted.filter(m => m.type === 'runCell' && !seen.has(m.id))) {
      const first = [...seen.values()].filter(code => code === message.code).length === 0;
      seen.set(message.id, message.code);
      const loaded = first && (message.code.includes('OUT') || message.code.includes('SETUP_VALUE = 5')) ? 'matplotlib' : null;
      worker.reply({type: 'result', id: message.id, value: {entries: [{type: 'stdout', message: 'ran ' + message.code}], images: [], loaded}});
    }
  };
  for (let i = 0; i < 12; i++) { answerAll(); await tick(); }
  const runs = worker.posted.filter(m => m.type === 'runCell');
  const byCode = code => runs.filter(m => m.code === code);
  assert.equal(byCode('print("OUT", SETUP_VALUE)').length, 2, 'the output cell is run again, once');
  assert.equal(byCode('SETUP_VALUE = 5').length, 2, 'the setup cell is run again, once');
  assert.equal(byCode('print("LATER")').length, 1, 'a cell that needed nothing is run once');
  // An empty note: the worker loads the package and says nothing; the rerun asks for none.
  assert.deepEqual(byCode('print("OUT", SETUP_VALUE)').map(m => m.lateNote), ['', null]);
  // A cell with a Run button: the note, no second run by the page.
  p.runButtons()[0].click(); await tick(); await tick();
  const clicked = worker.posted.filter(m => m.type === 'runCell' && m.code === 'print(6 * 7)');
  assert.equal(clicked.length, 1);
  assert.equal(clicked[0].lateNote, p.w.QP_L.lateLoaded);
  worker.reply({type: 'result', id: clicked[0].id, value: {entries: [], images: [], loaded: 'matplotlib'}});
  for (let i = 0; i < 4; i++) await tick();
  assert.equal(worker.posted.filter(m => m.type === 'runCell' && m.code === 'print(6 * 7)').length, 1, 'the learner runs it again');
  p.w.close();
});

test('Stop skips the interrupted interactive autorun but reruns hidden setup and keeps edits', async t => {
  const p = page({cells: [
    {id: 1, code: 'helpers = [42]', options: {context: 'setup', autorun: 'true'}},
    {id: 2, code: 'long_job()', options: {context: 'interactive', autorun: 'true'}},
    {id: 3, code: 'print(helpers)', options: {context: 'interactive', autorun: 'true'}}
  ]});
  t.after(() => p.w.close());
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick();
  p.workers[0].answer('runCell', {entries: [], images: []});
  await tick();
  const unit = p.units()[1].primaryUnit;
  unit.editor.setValue('my_draft = 1');
  const header = p.w.document.querySelector('.ctm-python-status button');
  header.hidden = false;
  header.focus();
  header.click();
  await tick();
  await p.stage1(1);
  p.workers[1].reply({type: 'setup', ok: true});
  await drain(p.workers[1]);
  assert.deepEqual(p.runCells(p.workers[1]), ['helpers = [42]', 'print(helpers)']);
  assert.equal(unit.getCode(), 'my_draft = 1');
  assert.equal(p.w.document.activeElement, unit.runButton);
  unit.runButton.click();
  await tick();
  assert.equal(p.runCells(p.workers[1]).at(-1), 'my_draft = 1');
});

for (const interrupted of [true, false]) {
  test('isolated Stop checks interruption before reusing the notebook (' + interrupted + ')', async t => {
    const p = page({cells: [CELLS[0]], isolated: true});
    t.after(() => p.w.close());
    await p.stage1(0);
    const [worker] = p.workers;
    worker.reply({type: 'setup', ok: false, message: 'offline'});
    await tick();
    const [run] = p.runButtons();
    run.click();
    await tick();
    const unit = p.units()[0].primaryUnit;
    unit.editor.setValue('edited = True');
    run.focus();
    run.click();
    worker.answer('runCell', {entries: [], images: [], interrupted});
    await tick();
    assert.equal(unit.getCode(), 'edited = True');
    if (!interrupted) {
      assert.equal(worker.terminated, true);
      assert.match(unit.outputCodeDiv.textContent, /Python was restarted/);
      return;
    }
    assert.equal(worker.terminated, false);
    assert.equal(p.w.document.activeElement, run);
    run.dispatchEvent(new p.w.MouseEvent('click', {detail: 2}));
    await tick();
    assert.equal(p.runCells(worker).length, 1);
    p.w.document.querySelector('.qpyodide-button-retry').click();
    worker.reply({type: 'setup', ok: true});
    await tick();
    assert.equal(p.status(), p.w.QP_L.engineReady);
    run.click();
    await tick();
    assert.equal(p.runCells(worker).at(-1), 'edited = True');
  });
}

for (const action of ['reset', 'delete']) test(action + ' stops the active notebook before clearing its editor', async t => {
  const p = page({cells: [CELLS[0]]});
  t.after(() => p.w.close());
  await p.stage1(0);
  p.workers[0].reply({type: 'setup', ok: true});
  await tick();
  const unit = p.units()[0].primaryUnit;
  unit.editor.setValue('input()');
  unit.runButton.click();
  await tick();
  if (action === 'delete') {
    p.w.storedUnitsForTests.push(unit);
    p.w.qpyodideResetAllStorageUnits();
  }
  else unit.resetEditorToOriginal();
  await tick();
  assert.equal(p.workers[0].terminated, true);
  assert.equal(unit.getCode(), CELLS[0].code);
});
