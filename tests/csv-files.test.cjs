const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../_extensions/pyodide-interaktiv/qpyodide-csv.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('CSV panel waits for Python, tracks output, downloads only on request and clears on restart', async t => {
  const dom = new JSDOM('<body/>', {runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  w.qpyodideLang = 'nb';
  w.eval(source);
  const panel = w.qpyodideCsvPanel();
  w.document.body.append(panel);
  const [open, download] = panel.querySelectorAll('button');
  const files = panel.querySelector('select');
  const input = panel.querySelector('input');
  const status = panel.querySelector('[role=status]');
  const names = [];
  const downloads = [];
  const data = new w.Uint8Array([49, 59, 50]);
  w.URL.createObjectURL = blob => {
    assert.equal(blob.size, data.length);
    return 'blob:test';
  };
  w.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  w.qpyodideReady = Promise.resolve({csvFiles(action, filename, bytes) {
    if (action === 'list') return names.slice();
    if (action === 'import') {
      assert.deepEqual(bytes, data);
      names.push(filename);
      return {name: filename};
    }
    assert.equal(action, 'download');
    return {bytes: data};
  }});
  panel.open = true;
  assert.ok(open.disabled && download.disabled);
  w.qpyodideStartupPhaseDone = true;
  w.dispatchEvent(new w.Event('qpyodide-startup-done'));
  await tick();
  assert.ok(!open.disabled && download.disabled);
  assert.equal(open.textContent, 'Åpne CSV');
  const file = {name:'<b>måling.csv', size:data.length, arrayBuffer: async () => data.buffer};
  Object.defineProperty(input, 'files', {value:[file]});
  input.onchange();
  await tick();
  assert.equal(files.value, file.name);
  assert.equal(panel.querySelector('b'), null);
  assert.ok(status.textContent.includes(file.name));
  names.push('result.csv');
  w.dispatchEvent(new w.Event('qpyodide-files-changed'));
  await tick();
  assert.equal(files.options.length, 2);
  assert.deepEqual(downloads, []);
  files.value = 'result.csv';
  download.click();
  await tick();
  assert.deepEqual(downloads, ['result.csv']);
  file.size = 11 * 1024 * 1024;
  input.onchange();
  assert.match(status.textContent, /10 MiB/);
  assert.equal(names.length, 2);
  w.qpyodideStartupPhaseDone = false;
  w.dispatchEvent(new w.Event('qpyodide-runtime-restart'));
  assert.ok(open.disabled && download.disabled);
  assert.equal(files.options.length, 0);
});
