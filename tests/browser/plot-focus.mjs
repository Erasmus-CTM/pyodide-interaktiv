// Keyboard focus around an interactive plot, in a real browser, with the shipped WebAgg client and plot code.
//   node tests/browser/plot-focus.mjs        (needs Playwright; no network)
//   BROWSER=firefox|webkit|chromium (default chromium); CHROMIUM_PATH names a Chromium binary
// The notebook worker is replaced by a small stand-in that answers the plot messages with one frame, so no Pyodide is
// needed. When Python restarts (Stop, or a Python that had to be replaced), an interactive plot goes back to its image
// with a line that says to run the cell again: keyboard focus that was on the plot's controls moves to that line
// instead of being lost. A new interactive plot (the first one, or the one after running the cell again) leaves
// keyboard focus where the student is, for example on Run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as playwright from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = name => fs.readFileSync(path.join(ROOT, '_extensions/pyodide-interaktiv', name), 'utf8');
const FILES = {'/webagg.js': read('qpyodide-webagg.js'), '/plots.js': read('qpyodide-canvas-plots.js')};
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGP4z8AARww4OQD1MQv1NXv7ggAAAABJRU5ErkJggg==';
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>plots</title></head><body>
<button id="run" type="button">Run</button>
<div id="out"><figure id="static"><img alt="the plot as an image" src="data:image/png;base64,${PNG}"></figure></div>
<button id="next" type="button">Next cell</button>
<script>
globalThis.QP_L = {plotRestart: 'Python restarted. Run the cell again to use the plot controls.', canvasBarValueLabel: 'Value'};
</script>
<script src="/webagg.js"></script><script src="/plots.js"></script>
<script>
const PNG = ${JSON.stringify(PNG)};
// The notebook worker's side of the plot messages: one frame for every request.
globalThis.makeWorker = () => ({plotEvent: async (action) => {
  if (action === 'init') return JSON.stringify({icons: {home: PNG, zoom: PNG},
    toolbar_items: [['Home', 'Reset original view', 'home', 'home'], ['Zoom', 'Zoom to rectangle', 'zoom', 'zoom_to_rect']],
    extensions: ['png'], default_extension: 'png'});
  if (action === 'open' || action === 'events') return JSON.stringify([{png: PNG}]);
  return '[]';
}});
// A run of the cell: a new image, then the interactive plot for it.
globalThis.runCell = async worker => {
  const out = document.getElementById('out');
  out.replaceChildren();
  const figure = document.createElement('figure');
  figure.innerHTML = '<img alt="the plot as an image" src="data:image/png;base64,' + PNG + '">';
  out.appendChild(figure);
  await workerPlots(worker, out, ['figure'], {});
};
globalThis.restart = proxy => dispatchEvent(new CustomEvent('qpyodide-runtime-restart', {detail: {proxy}}));
globalThis.focused = () => {
  const e = document.activeElement;
  if (!e || e === document.body) return 'body';
  if (e.id) return '#' + e.id;
  if (e.closest('.qpyodide-canvas-figure')) return 'plot ' + e.tagName.toLowerCase();
  return e.tagName.toLowerCase() + (e.getAttribute('role') ? '[role=' + e.getAttribute('role') + ']' : '');
};
</script></body></html>`;

const server = http.createServer((request, response) => {
  const file = FILES[request.url];
  response.writeHead(200, {'content-type': file ? 'text/javascript' : 'text/html'});
  response.end(file || PAGE);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const engine = process.env.BROWSER || 'chromium';
const browser = await playwright[engine].launch(engine === 'chromium' && process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
console.log('browser: ' + engine + ' ' + browser.version());
const failures = [];
const check = async (name, run) => { try { await run(); console.log('ok   ' + name); } catch (error) { failures.push(name); console.log('FAIL ' + name + '\n' + (error.stack || error)); } };

async function open() {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', error => console.log('pageerror:', error.message));
  await page.goto(origin + '/');
  return {context, page};
}
// Run the cell with keyboard focus on Run, as after pressing it, and wait until the interactive plot is shown and
// well past the moment the plot client used to take the focus (100 ms after it opens a figure).
async function runWithFocusOnRun(page, worker = 'first') {
  await page.focus('#run');
  await page.evaluate(name => { globalThis.workers = globalThis.workers || {}; globalThis.workers[name] = makeWorker(); return runCell(globalThis.workers[name]); }, worker);
  await page.waitForSelector('.qpyodide-canvas-figure:not([hidden]) .mpl-toolbar button');
  await page.waitForTimeout(400);
}

await check('a new interactive plot leaves keyboard focus on Run', async () => {
  const {context, page} = await open();
  await runWithFocusOnRun(page);
  assert.equal(await page.evaluate(() => focused()), '#run');
  // The plot itself still takes keyboard focus when the student clicks into it (for its own shortcuts).
  await page.click('.qpyodide-canvas-figure canvas.mpl-canvas, .qpyodide-canvas-figure div[tabindex]', {force: true, position: {x: 2, y: 2}});
  assert.match(await page.evaluate(() => focused()), /^plot /);
  await context.close();
});

await check('a restart while focus is on a plot control moves focus to the line that says to run the cell again', async () => {
  const {context, page} = await open();
  await runWithFocusOnRun(page);
  await page.focus('.qpyodide-canvas-figure .mpl-toolbar button');
  assert.equal(await page.evaluate(() => focused()), 'plot button');
  await page.evaluate(() => restart(globalThis.workers.first));
  assert.equal(await page.$('.qpyodide-canvas-figure'), null, 'the controls of the old plot are gone');
  assert.equal(await page.$eval('#out figure img', img => img.alt), 'the plot as an image', 'the image is back');
  const note = await page.$eval('#out [role=status]', e => e.textContent);
  assert.equal(note, 'Python restarted. Run the cell again to use the plot controls.');
  assert.equal(await page.evaluate(() => focused()), 'p[role=status]', 'focus is on the line, not lost to the page');
  // Tab goes on from there to the next control of the page. (WebKit, as Safari on macOS, may leave buttons out of
  // Tab by default.)
  if (engine !== 'webkit') {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => focused()), '#next');
  }
  await context.close();
});

await check('a restart while focus is elsewhere leaves it there', async () => {
  const {context, page} = await open();
  await runWithFocusOnRun(page);
  await page.focus('#next');
  await page.evaluate(() => restart(globalThis.workers.first));
  assert.equal(await page.$('.qpyodide-canvas-figure'), null);
  assert.equal(await page.evaluate(() => focused()), '#next');
  await context.close();
});

await check('running the cell again after a restart brings the controls back and leaves focus on Run', async () => {
  const {context, page} = await open();
  await runWithFocusOnRun(page, 'first');
  await page.focus('.qpyodide-canvas-figure .mpl-toolbar button');
  await page.evaluate(() => restart(globalThis.workers.first));
  // The new Python: run the cell again from Run.
  await runWithFocusOnRun(page, 'second');
  assert.equal(await page.$$eval('.qpyodide-canvas-figure', figures => figures.length), 1);
  assert.equal(await page.$('#out [role=status]'), null, 'the run replaced the line');
  assert.equal(await page.evaluate(() => focused()), '#run');
  // The old worker's restart no longer touches the new plot.
  await page.evaluate(() => restart(globalThis.workers.first));
  assert.ok(await page.$('.qpyodide-canvas-figure:not([hidden]) .mpl-toolbar button'));
  await context.close();
});

await browser.close();
server.close();
if (failures.length) {
  console.log(failures.length + ' failed: ' + failures.join('; '));
  process.exit(1);
}
console.log('all passed');
