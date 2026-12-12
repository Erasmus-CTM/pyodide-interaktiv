// A cell's HTML output in Chromium, with the shipped renderer (audit part 2, F13).
//   node tests/browser/html-output.mjs        (needs Playwright; no network)
// The page is served from a real origin and holds what a script must not reach: an
// AI-feedback key in localStorage, other components' records, a marker element.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RENDERER = fs.readFileSync(path.join(ROOT, '_extensions/pyodide-interaktiv/qpyodide-cell-classes.js'), 'utf8');
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>host</title></head><body><main id="cells"></main>' +
  '<p id="host-marker">host page</p><script src="/renderer.js"></script></body></html>';

const requests = [];
const server = http.createServer((request, response) => {
  requests.push(request.url);
  if (request.url === '/renderer.js') { response.writeHead(200, {'content-type': 'text/javascript'}); response.end(RENDERER); return; }
  response.writeHead(200, {'content-type': 'text/html'}); response.end(PAGE);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
const failures = [];
const check = async (name, run) => { try { await run(); console.log('ok   ' + name); } catch (error) { failures.push(name); console.log('FAIL ' + name + '\n' + (error.stack || error)); } };

async function open(examOutput = false) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', error => console.log('pageerror:', error.message));
  await page.goto(origin + '/');
  await page.evaluate(exam => {
    if (exam) globalThis.qpyodideExamOutput = true;
    localStorage.setItem('ai-feedback-config-v1', JSON.stringify({mode: 'api', apiKey: 'sk-PREVIOUS-USER-KEY'}));
    localStorage.setItem('ctm|1|course|page|ex1', JSON.stringify({result: {status: 'wrong', score: 0}}));
    globalThis.render = html => qpyodideRenderHtmlOutput(document.getElementById('cells'), html);
  }, examOutput);
  return {context, page};
}
const frameOf = async (page, index = 0) => {
  const handle = (await page.$$('#cells iframe'))[index];
  const frame = await handle.contentFrame();
  await frame.waitForLoadState('load');
  return {handle, frame};
};
const heightOf = (page, index = 0) => page.evaluate(i => document.querySelectorAll('#cells iframe')[i].getBoundingClientRect().height, index);

// What a hostile script tries; the result is written into the frame, which the test reads.
const PROBE = `<div id="probe">probe</div><script>
  var out = {};
  function attempt(name, fn) { try { out[name] = String(fn()); } catch (e) { out[name] = 'blocked:' + e.name; } }
  attempt('parentStorage', function () { return parent.localStorage.getItem('ai-feedback-config-v1'); });
  attempt('parentRecord', function () { return parent.localStorage.getItem('ctm|1|course|page|ex1'); });
  attempt('parentDocument', function () { return parent.document.getElementById('host-marker').textContent; });
  attempt('topDocument', function () { return top.document.title; });
  attempt('ownStorage', function () { return window.localStorage.length; });
  attempt('ownSession', function () { return window.sessionStorage.length; });
  attempt('ownCookie', function () { return document.cookie; });
  attempt('parentWrite', function () { parent.document.body.setAttribute('data-hacked', '1'); return 'wrote'; });
  attempt('parentLocation', function () { parent.location.href = 'about:blank'; return 'navigated'; });
  attempt('topNavigation', function () { top.location.href = 'about:blank'; return 'navigated'; });
  attempt('origin', function () { return location.origin; });
  document.getElementById('probe').setAttribute('data-out', JSON.stringify(out));
</script>`;

await check('a script in the output cannot read or change the page, its storage or its location', async () => {
  const {context, page} = await open();
  await page.evaluate(html => render(html), PROBE);
  const {frame} = await frameOf(page);
  await frame.waitForSelector('#probe[data-out]', {state: 'attached'});
  const out = JSON.parse(await frame.evaluate(() => document.getElementById('probe').getAttribute('data-out')));
  for (const name of ['parentStorage', 'parentRecord', 'parentDocument', 'topDocument', 'ownStorage', 'ownSession', 'ownCookie', 'parentWrite', 'parentLocation', 'topNavigation']) {
    assert.match(out[name], /^blocked:/, name + ' -> ' + out[name]);
  }
  assert.equal(out.origin, 'null', 'an opaque origin');
  assert.equal(await page.evaluate(() => document.body.hasAttribute('data-hacked')), false);
  assert.equal(await page.evaluate(() => location.href), origin + '/');
  assert.equal(await page.evaluate(() => localStorage.getItem('ai-feedback-config-v1')), JSON.stringify({mode: 'api', apiKey: 'sk-PREVIOUS-USER-KEY'}));
  assert.equal(await page.evaluate(() => document.querySelectorAll('#probe, #cells script').length), 0, 'no node of the output in the page');
  assert.equal(await page.evaluate(() => document.getElementById('cells').querySelectorAll(':scope > .qpyodide-html-output > *').length), 1);
  await context.close();
});

await check('rich output still works: styled HTML, a table, svg, an image, and script that draws', async () => {
  const {context, page} = await open();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
  await page.evaluate(([html]) => render(html), [`<h3 style="color:rgb(1,2,3)">Title</h3><table><tr><td>a</td><td>b</td></tr></table>
    <svg width="40" height="40"><circle cx="20" cy="20" r="10" fill="red"/></svg><img id="pic" src="data:image/png;base64,${png}" width="10" height="10">
    <div id="made"></div><script>document.getElementById('made').textContent = 'drawn by script';</script>`]);
  const {frame} = await frameOf(page);
  assert.equal(await frame.locator('h3').innerText(), 'Title');
  assert.equal(await frame.locator('td').count(), 2);
  assert.equal(await frame.locator('svg circle').count(), 1);
  assert.equal(await frame.locator('#pic').evaluate(img => img.complete && img.naturalWidth), 1);
  assert.equal(await frame.locator('#made').innerText(), 'drawn by script');
  assert.equal(await frame.locator('h3').evaluate(el => getComputedStyle(el).color), 'rgb(1, 2, 3)');
  await context.close();
});

await check('the frame grows and shrinks with its content, up to a limit', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<div id="box" style="height:600px;background:#eee">tall</div>'));
  await page.waitForFunction(() => { const h = document.querySelector('#cells iframe').getBoundingClientRect().height; return h >= 600 && h < 700; });
  const {frame} = await frameOf(page);
  await frame.evaluate(() => { document.getElementById('box').style.height = '90px'; });
  await page.waitForFunction(() => { const h = document.querySelector('#cells iframe').getBoundingClientRect().height; return h >= 90 && h < 110; });
  await frame.evaluate(() => { document.getElementById('box').style.height = '50000px'; });
  await page.waitForFunction(() => document.querySelector('#cells iframe').getBoundingClientRect().height === 10000);
  await context.close();
});

await check('a forged size is ignored; a frame resizes only itself', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<div style="height:120px">one</div>'));
  await page.evaluate(() => render('<div style="height:120px">two</div><script>setTimeout(function () { parent.postMessage({protocol: "qpyodide-html-output", version: 1, type: "size", height: 4321}, "*"); }, 50);</script>'));
  await page.waitForFunction(() => document.querySelectorAll('#cells iframe')[1].getBoundingClientRect().height === 4321);
  assert.ok(await heightOf(page, 0) < 200, 'the first frame was not resized by the second');
  // The page itself, and a message with a page origin, are not the frame.
  const before = await heightOf(page, 0);
  await page.evaluate(() => { window.postMessage({protocol: 'qpyodide-html-output', version: 1, type: 'size', height: 3000}, '*'); });
  await page.waitForTimeout(300);
  assert.equal(await heightOf(page, 0), before);
  assert.equal(await heightOf(page, 1), 4321);
  await context.close();
});

await check('a script cannot load from the network, and a frame that navigates itself is removed', async () => {
  const {context, page} = await open();
  const attempted = new Set(), blocked = new Map();
  page.on('request', request => { if (/cdn\.invalid|tracker\.invalid/.test(request.url())) attempted.add(request.url()); });
  page.on('requestfailed', request => blocked.set(request.url(), request.failure()?.errorText || ''));
  await page.evaluate(() => render('<script src="https://cdn.invalid/lib.js"></script><img src="https://tracker.invalid/p.png"><script>fetch("https://tracker.invalid/f").catch(function(){}); window.csp = 1;</script>'));
  await frameOf(page);
  await page.waitForTimeout(500);
  // The browser may report the attempt, but the policy refuses it before any request is sent.
  assert.ok(attempted.size > 0 && [...attempted].every(url => /csp/i.test(blocked.get(url) || '')), 'every external load was refused by the policy: ' + JSON.stringify([...attempted].map(url => [url, blocked.get(url)])));
  await page.evaluate(() => render('<script>setTimeout(function () { location.href = "about:blank#x"; location.reload(); }, 50);</script>'));
  await page.waitForFunction(() => document.querySelectorAll('#cells iframe').length === 1, null, {timeout: 5000});
  await context.close();
});

await check('a real matplotlib animation player (to_jshtml) runs in the frame', async () => {
  const run = spawnSync('python3', ['-c', 'import matplotlib; matplotlib.use("Agg")\nfrom matplotlib import animation, pyplot as plt\nfig, ax = plt.subplots(figsize=(2,2))\nline, = ax.plot([0,1],[0,1])\nani = animation.FuncAnimation(fig, lambda i: line.set_ydata([0,i/3]), frames=4, interval=50)\nprint(ani.to_jshtml())'], {encoding: 'utf8', maxBuffer: 64 << 20});
  if (run.status !== 0 && process.env.CI) throw new Error('matplotlib is required in CI: ' + run.stderr);
  if (run.status !== 0) { console.log('     skipped: matplotlib is not installed here'); return; }
  const {context, page} = await open();
  await page.evaluate(html => render(html), run.stdout.trim());
  const {frame} = await frameOf(page);
  await frame.waitForSelector('img, canvas', {timeout: 10000});
  await frame.waitForFunction(() => document.querySelector('button, input[type=button]') !== null, null, {timeout: 10000});
  assert.ok(await heightOf(page) > 150, 'the frame grew to the player');
  await context.close();
});

await check('exam output mode: no frame, the HTML is literal text', async () => {
  const {context, page} = await open(true);
  const html = '<img src="https://outside.invalid/a" onerror="while(true){}"><script>while(true){}</script>';
  await page.evaluate(h => render(h), html);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#cells iframe, #cells script, #cells img').length), 0);
  assert.equal(await page.evaluate(() => document.getElementById('cells').textContent), html);
  await context.close();
});

await browser.close();
server.close();
if (failures.length) { console.log(failures.length + ' failed'); process.exit(1); }
console.log('HTML output browser test passed.');
