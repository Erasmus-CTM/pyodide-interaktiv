const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../_extensions/pyodide-interaktiv/qpyodide-files.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('File panel waits for Python, tracks output, downloads only on request and clears on restart', async t => {
  const dom = new JSDOM('<body/>', {runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  w.qpyodideLang = 'nb';
  w.eval(source);
  const policy = {extensions: ['csv', 'jpeg'], maxMiB: 0.5, totalMiB: 2};
  const panel = w.qpyodideFilePanel(policy);
  w.document.body.append(panel);
  const [open, download, remove] = panel.querySelectorAll('button');
  const rows = () => [...panel.querySelectorAll('.qpyodide-files-list input')];
  const all = panel.querySelector('input[type=checkbox]');
  let selection = [];
  w.CTMFilePicker = {pick: async options => {
    assert.equal(options.multiple, true);
    assert.equal(options.accept, '.csv,.jpeg');
    return selection;
  }};
  const status = panel.querySelector('[role=status]');
  const names = [];
  const downloads = [];
  const data = new w.Uint8Array([49, 59, 50]);
  w.URL.createObjectURL = blob => {
    assert.equal(blob.size, data.length);
    return 'blob:test';
  };
  w.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  w.qpyodideReady = Promise.resolve({transferFiles(action, limits, items) {
    assert.equal(limits, policy);
    if (action === 'list') return {
      files: names.map(name => ({name, id: name, size: 3})), used: names.length * 3
    };
    if (action === 'import') {
      assert.equal(items.length, 1);
      names.push(items[0].name);
      return {added: [items[0].name]};
    }
    if (action === 'delete') {
      for (const {name} of items) names.splice(names.indexOf(name), 1);
      return {removed: items.length};
    }
    assert.equal(action, 'download');
    return data;
  }});
  panel.open = true;
  assert.ok(open.disabled && download.disabled);
  w.qpyodideStartupPhaseDone = true;
  w.dispatchEvent(new w.Event('qpyodide-startup-done'));
  await tick();
  assert.ok(!open.disabled && download.disabled);
  assert.equal(open.textContent, 'Åpne filer');
  await open.onclick();
  assert.deepEqual(names, []);
  assert.match(panel.textContent, /0.5 MiB per fil/);
  const file = {name:'<b>måling.csv', size:data.length, arrayBuffer: async () => data.buffer};
  selection = [file];
  await open.onclick();
  await tick();
  assert.equal(rows()[0].value, file.name);
  assert.equal(panel.querySelector('meter').value, 3);
  assert.equal(panel.querySelector('b'), null);
  assert.ok(status.textContent.includes(file.name));
  names.push('result.JPEG');
  w.dispatchEvent(new w.Event('qpyodide-files-changed'));
  await tick();
  assert.equal(rows().length, 2);
  assert.deepEqual(downloads, []);
  all.click();
  assert.equal(download.textContent,'Last ned ZIP (2)');
  rows()[0].click();
  assert.ok(all.indeterminate);
  assert.equal(download.textContent,'Last ned fil');
  download.click();
  await tick();
  assert.deepEqual(downloads, ['result.JPEG']);
  file.arrayBuffer = () => assert.fail('rejected before reading');
  file.name = 'unlisted.png';
  await open.onclick();
  assert.match(status.textContent, /filtype/);
  file.name = 'large.JPEG';
  file.size = 512 * 1024 + 1;
  await open.onclick();
  assert.match(status.textContent, /0.5 MiB/);
  assert.equal(names.length, 2);
  w.confirm = message => {
    assert.match(message, /result.JPEG/);
    return false;
  };
  remove.click();
  assert.equal(names.length, 2);
  w.confirm = () => true;
  remove.click();
  await tick();
  assert.deepEqual(names,['<b>måling.csv']);
  assert.equal(panel.querySelector('meter').value, 3);
  rows()[0].click();
  download.click();
  w.qpyodideStartupPhaseDone = false;
  w.dispatchEvent(new w.Event('qpyodide-runtime-restart'));
  assert.ok(open.disabled && download.disabled);
  await tick();
  assert.equal(rows().length, 0);
  assert.equal(panel.querySelector('meter').value, 0);
  assert.deepEqual(downloads, ['result.JPEG'], 'restart invalidates a pending download');
});

test('File storage failures remain visible when the panel is closed', async t => {
  const dom = new JSDOM('<body/>', {runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  w.eval(source);
  w.qpyodideStartupPhaseDone = true;
  let storageFailed = false;
  w.qpyodideReady = Promise.resolve({transferFiles: async () => ({files:[], used:0, storageFailed})});
  const panel = w.qpyodideFilePanel({persist:true, maxMiB:10, totalMiB:50});
  w.document.body.append(panel);
  await tick();
  assert.match(panel.textContent, /saved in this browser/);
  storageFailed = true;
  w.dispatchEvent(new w.Event('qpyodide-files-changed'));
  await tick();
  assert.equal(panel.open, false);
  assert.match(panel.querySelector('summary').textContent, /temporary/);
  assert.doesNotMatch(panel.textContent, /saved in this browser/);
});
