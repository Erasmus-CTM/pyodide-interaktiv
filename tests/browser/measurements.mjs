// Same prerequisites as preload.mjs. No external requests allowed at run time.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as H from './preload-harness.mjs';

const read = name => fs.readFileSync(path.join(H.ROOT, name), 'utf8');
const example = read('measurements.qmd');
assert.ok(example.includes(read('measurements.py')));
const dir = H.renderProject({
  'measurements.qmd': example,
  'plain.qmd': H.cell('print(40 + 2)'),
  'numbers.qmd': '---\npyodide:\n  preload-packages: false\n---\n' +
    H.cell('from ctm_data import recording\nimport sys\nprint("matplotlib" in sys.modules)')
}, {
  local: true, filters: ['pyodide-interaktiv'],
  components: {'pyodide-interaktiv': path.join(H.ROOT, '_extensions/pyodide-interaktiv')}
});
let site, browser, h;
try {
  await H.localBundle(dir, ['pyodide_http', 'micropip', 'numpy', 'matplotlib']);
  H.renderQuarto(dir);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'plain.html'), 'utf8'), /qpyodide-data|file-picker\.js/);
  site = await H.serve(dir);
  browser = await H.launch();
  console.log('Chromium', browser.version(), 'Pyodide', H.VERSION);
  async function open(name) {
    h = await H.open(browser, site.base, name + '.html', {local: true});
    await H.whenReady(h, 60000);
    await h.page.waitForFunction(() => globalThis.qpyodideStartupPhaseDone);
  }
  async function close() {
    assert.deepEqual(h.log.external, []);
    assert.deepEqual(h.log.errors, []);
    await h.context.close();
  }
  await open('measurements');
  const {page} = h;
  const run = async () => H.run(h, 1, 30000);
  const demo = await run();
  assert.match(demo.text, /Marker 2 at 0.08 s, code 5/);
  assert.equal(demo.images, 1);
  const panel = page.locator('.qpyodide-files');
  await panel.locator('summary').click();
  const pending = page.waitForEvent('filechooser');
  await panel.locator('button').first().click();
  const files = {
    'one.csv': 'elapsed_ms,Q\n17,4\n18,5\n',
    'bad.csv': 'elapsed_ms,Q\n19,NaN\n',
    'two.csv': 'elapsed_ms,event,event_seq,R,v_s\n2,4,1,,\n7,0,0,3,0\n7,4,2,,1'
  };
  await (await pending).setFiles(Object.entries(files).map(([name, text]) =>
    ({name, buffer: Buffer.from(text), mimeType: 'text/csv'})));
  await panel.getByRole('checkbox', {name: 'two.csv'}).waitFor();
  const select = filename => page.evaluate(name => {
    const model = monaco.editor.getModels().find(m => m.getValue().includes('filename = '));
    model.setValue(model.getValue().replace(/filename = "[^"]*"/, 'filename = "' + name + '"'));
  }, filename);
  await select('one.csv');
  assert.match((await run()).text, /2 samples \(17 to 18 ms\)/);
  await select('bad.csv');
  assert.match((await run()).text, /Line 2, Q:.*finite/);
  await select('two.csv');
  const second = await run();
  assert.match(second.text, /Marker 2 at 0.007 s, code 4/);
  assert.equal(second.images, 1);
  await page.evaluate(async () => { await mainPyodide.restart(); });
  await H.whenReady(h);
  await page.waitForFunction(() => globalThis.qpyodideStartupPhaseDone);
  await select('');
  await page.evaluate(() => { delete globalThis.__runs; });
  assert.match((await run()).text, /Synthetic recordings/);
  await close();
  await open('numbers');
  assert.equal((await run()).text, 'False');
  assert.ok(!h.log.requests.some(r => r.name.startsWith('matplotlib-')));
  await close();
  await open('plain');
  assert.equal((await run()).text, '42');
  assert.ok(!h.log.requests.some(r => /^(numpy|matplotlib)-/.test(r.name)));
  await close();
  console.log('Passed offline example, picker, validation, switching, plots, restart, numeric and ordinary pages');
} catch (error) {
  console.error(h?.log.console.slice(-8), h?.log.errors);
  throw error;
} finally {
  await browser?.close();
  site?.server.close();
  fs.rmSync(dir, {recursive: true, force: true});
}
