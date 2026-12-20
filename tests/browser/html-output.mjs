// A cell's HTML output in a real browser, with the shipped renderer: it runs in a sandboxed frame that cannot reach the page.
//   node tests/browser/html-output.mjs        (needs Playwright; no network)
//   BROWSER=firefox|webkit|chromium (default chromium); CHROMIUM_PATH names a Chromium binary
// CI runs it in all three engines (Safe Exam Browser on macOS is WebKit).
// The page is served from a real origin and holds what a script must not reach: an
// AI-feedback key in localStorage, other components' records, a marker element.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as playwright from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// RENDERER_FILE: another version of the renderer, to see what a test says about it (the tests of a fix fail on the version before it).
const RENDERER = fs.readFileSync(process.env.RENDERER_FILE || path.join(ROOT, '_extensions/pyodide-interaktiv/qpyodide-cell-classes.js'), 'utf8');
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>host</title></head><body><main id="cells"></main>' +
  '<p id="host-marker">host page</p><script src="/renderer.js"></script></body></html>';

const requests = [];
const server = http.createServer((request, response) => {
  requests.push(request.url);
  // A server that sends the start of a page and never finishes it (the load of a navigation never ends).
  if (request.url === '/hang') { response.writeHead(200, {'content-type': 'text/html'}); response.write('<p>FOREIGN partial page</p>' + ' '.repeat(2048)); return; }
  if (request.url === '/renderer.js') { response.writeHead(200, {'content-type': 'text/javascript'}); response.end(RENDERER); return; }
  response.writeHead(200, {'content-type': 'text/html'}); response.end(PAGE);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const engine = process.env.BROWSER || 'chromium';
const browser = await playwright[engine].launch(engine === 'chromium' && process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
console.log('browser: ' + engine + ' ' + browser.version());
const failures = [];
const check = async (name, run) => { try { await run(); console.log('ok   ' + name); } catch (error) { failures.push(name); console.log('FAIL ' + name + '\n' + (error.stack || error)); } };

async function open(examOutput = false, using = browser) {
  const context = await using.newContext();
  const page = await context.newPage();
  page.on('pageerror', error => console.log('pageerror:', error.message));
  await page.goto(origin + '/');
  await page.evaluate(exam => {
    if (exam) globalThis.qpyodideExamOutput = true;
    document.cookie = 'hostcookie=secret; path=/';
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
  // (The attempts to navigate the page may throw or be ignored, by engine: the page's address is checked below.)
  // (A sandboxed document without allow-same-origin gets an error, or in WebKit an empty string, for document.cookie: never the page's cookie.)
  assert.ok(/^blocked:/.test(out.ownCookie) || out.ownCookie === '', 'cookie: ' + out.ownCookie);
  for (const name of ['parentStorage', 'parentRecord', 'parentDocument', 'topDocument', 'ownStorage', 'ownSession', 'parentWrite']) {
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
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
  await page.evaluate(([html]) => render(html), [`<h3 style="color:rgb(1,2,3)">Title</h3><table><tr><td>a</td><td>b</td></tr></table>
    <svg width="40" height="40"><circle cx="20" cy="20" r="10" fill="red"/></svg><img id="pic" src="data:image/png;base64,${png}" width="10" height="10">
    <div id="made"></div><script>document.getElementById('made').textContent = 'drawn by script';</script>`]);
  const {frame} = await frameOf(page);
  assert.equal(await frame.locator('h3').innerText(), 'Title');
  assert.equal(await frame.locator('td').count(), 2);
  assert.equal(await frame.locator('svg circle').count(), 1);
  await frame.waitForFunction(() => { const img = document.getElementById('pic'); return img.complete && img.naturalWidth === 1; }, null, {timeout: 10000});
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
  // Without the frame's token (a message the frame's own cell makes up) nothing counts; the token is in the frame's own document.
  await page.evaluate(() => render('<div style="height:120px">two</div><script>setTimeout(function () { parent.postMessage({protocol: "qpyodide-html-output", version: 1, type: "size", height: 4321, token: "0".repeat(32)}, "*"); parent.postMessage({protocol: "qpyodide-html-output", version: 1, type: "size", height: 4321}, "*"); }, 800);</script>'));
  await page.waitForTimeout(1600);
  assert.ok(await heightOf(page, 1) < 300, 'a size without the frame\'s token is ignored: ' + await heightOf(page, 1));
  // A frame that knows its own token (read from its own document) resizes itself, and only itself.
  await page.evaluate(() => render('<div style="height:120px">three</div><script>setTimeout(function () { var token = /var N=\'([0-9a-f]+)\'/.exec(document.scripts[0].textContent)[1]; parent.postMessage({protocol: "qpyodide-html-output", version: 1, type: "size", height: 4321, token: token, id: 1}, "*"); }, 800);</script>'));
  await page.waitForFunction(() => document.querySelectorAll('#cells iframe')[2].getBoundingClientRect().height === 4321);
  assert.ok(await heightOf(page, 0) < 200, 'the first frame was not resized');
  assert.ok(await heightOf(page, 1) < 300, 'the second frame was not resized');
  // The page itself, and a message with a page origin, are not the frame.
  const before = await heightOf(page, 0);
  await page.evaluate(() => { window.postMessage({protocol: 'qpyodide-html-output', version: 1, type: 'size', height: 3000}, '*'); });
  await page.waitForTimeout(300);
  assert.equal(await heightOf(page, 0), before);
  assert.equal(await heightOf(page, 2), 4321);
  await context.close();
});

await check('a script cannot load from the network, and the frame says so in a line', async () => {
  const {context, page} = await open();
  const attempted = new Set(), blocked = new Map();
  page.on('request', request => { if (/cdn\.invalid|tracker\.invalid/.test(request.url())) attempted.add(request.url()); });
  page.on('requestfailed', request => blocked.set(request.url(), request.failure()?.errorText || ''));
  await page.evaluate(() => render('<script>window.violations = []; document.addEventListener("securitypolicyviolation", function (e) { violations.push(e.blockedURI + " " + e.violatedDirective); });</script>' +
    '<p id="shown">plain output</p><script src="https://cdn.invalid/lib.js"></script><img src="https://tracker.invalid/p.png"><script>fetch("https://tracker.invalid/f").catch(function(){}); window.csp = 1;</script>'));
  const {frame} = await frameOf(page);
  await frame.waitForSelector('.qpyodide-csp-note', {timeout: 20000});
  const violations = await frame.evaluate(() => window.violations);
  for (const host of ['cdn.invalid', 'tracker.invalid']) assert.ok(violations.some(v => v.includes(host)), host + ' was refused by the policy: ' + JSON.stringify(violations));
  assert.equal(await frame.locator('.qpyodide-csp-note').count(), 1, 'one line, however many refusals');
  assert.equal(await frame.locator('.qpyodide-csp-note').innerText(), 'External resources are not loaded; include libraries inline.');
  assert.ok(await frame.locator('.qpyodide-csp-note').isVisible());
  assert.equal(await frame.locator('#shown').innerText(), 'plain output');
  // (Chromium only, and only for what it reports at all: the violations above are the proof; any request it did report must have been refused by the policy.)
  if (engine === 'chromium') assert.ok([...attempted].every(url => /csp/i.test(blocked.get(url) || '')), 'refused before a request: ' + JSON.stringify([...attempted].map(url => [url, blocked.get(url)])));
  // No request ever reached the network: a failed attempt is a refused one, never a response.
  await page.waitForTimeout(300);
  await context.close();
});

await check('plain output shows no note', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<p id="shown">fine</p>'));
  const {frame} = await frameOf(page);
  await frame.waitForSelector('#shown');
  await page.waitForTimeout(300);
  assert.equal(await frame.locator('.qpyodide-csp-note').count(), 0);
  await context.close();
});

// A frame that is not left alone stays: it is pinged after the load and answers. The page gives up on a
// frame that does not answer after ten pings (about 10 s), so "stays" is judged after 11.5 s.
const frameCount = page => page.evaluate(() => document.querySelectorAll('#cells iframe').length);
const STAYS_MS = 11500;
async function staysAndShows(html, {act, expectText, expectUrl = /^about:srcdoc/, ms = STAYS_MS} = {}) {
  const {context, page} = await open();
  await page.evaluate(h => render(h), html);
  const {frame} = await frameOf(page);
  if (act) await act(frame, page);
  await page.waitForTimeout(ms);
  assert.equal(await frameCount(page), 1, 'the frame is still there');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.qpyodide-html-removed').length), 0, 'and nothing says it was removed');
  const handle = (await page.$$('#cells iframe'))[0];
  const inner = await handle.contentFrame();
  const href = await inner.evaluate(() => location.href);
  assert.match(href, expectUrl, 'its document is its own: ' + href);
  const text = await inner.evaluate(() => document.body.innerText + '|' + !!document.getElementById('host-marker'));
  if (expectText) assert.ok(text.includes(expectText), 'the content: ' + text);
  assert.ok(text.endsWith('|false'), 'the page is not loaded into the frame: ' + text);
  assert.equal(await page.evaluate(() => location.href), origin + '/');
  await context.close();
}

await check('a frame that stays where it is is not removed', () => staysAndShows('<p>stays</p>', {expectText: 'stays'}));

await check('a frame that rewrites its own document after the load (document.open/write/close) is not removed', () =>
  staysAndShows('<p>x</p><script>addEventListener("load", function () { setTimeout(function () { document.open(); document.write("<p>rewritten</p>"); document.close(); }, 100); });</script>', {expectText: 'rewritten'}));

await check('a link inside the document (#part) is followed in the frame, not by loading the page into it', () =>
  staysAndShows('<a id="a" href="#s">to s</a><div style="height:300px"></div><h2 id="s">section</h2>' +
    '<script>addEventListener("load", function () { setTimeout(function () { document.getElementById("a").click(); }, 100); });</script>', {expectText: 'section'}));

await check('href="#" with an onclick that does not prevent the default stays in the frame', () =>
  staysAndShows('<a id="a" href="#" onclick="document.body.append(\'clicked\')">toggle</a>' +
    '<script>addEventListener("load", function () { setTimeout(function () { document.getElementById("a").click(); }, 100); });</script>', {expectText: 'clicked'}));

await check('an empty href and a real click (not a script click) stay in the frame as well', () =>
  staysAndShows('<a id="a" href="" style="display:block;width:200px;height:40px">reload?</a><a id="b" href="#top">top</a>', {
    expectText: 'reload?', act: async (frame, page) => { const box = await (await page.$('#cells iframe')).boundingBox(); await page.mouse.click(box.x + 20, box.y + 10); await page.waitForTimeout(300); },
  }));

// After document.open() the document has no <base> of ours any more (the frame's own script handles the links then).
const REWRITTEN = links => '<p>x</p><script>addEventListener("load", function () { setTimeout(function () { document.open(); document.write(' +
  JSON.stringify(links + '<div style="height:300px"></div><h2 id="s">section</h2><script>setTimeout(function () { var els = document.querySelectorAll("a"); for (var i = 0; i < els.length; i++) els[i].click(); }, 1200);</script>').replace(/<\//g, '<\\/') + '); document.close(); }, 100); });</script>';

await check('in a document that was rewritten (no <base> any more), links to #part, "#" and "" still stay in the frame', () =>
  staysAndShows(REWRITTEN('<a href="#s">one</a><a href="#" onclick="document.body.append(\'clicked\')">two</a><a href="">three</a>'), {expectText: 'clicked'}));

await check('in a document that was rewritten, a link to another page still takes the frame out', async () => {
  const {context, page} = await open();
  await page.evaluate(h => render(h), REWRITTEN('<a href="about:blank">away</a>'));
  await page.waitForFunction(() => document.querySelectorAll('#cells iframe').length === 0, null, {timeout: 20000});
  assert.match(await page.evaluate(() => document.getElementById('cells').textContent), /stopped responding or left its frame/);
  await context.close();
});

await check('a frame that is busy for a while after the load (4 s of work) is not removed', () =>
  staysAndShows('<p>plot</p><script>addEventListener("load", function () { setTimeout(function () { var t = Date.now(); while (Date.now() - t < 4000) {} }, 0); });</script>', {expectText: 'plot'}));

await check('a frame that is busy for 7 s after the load is not removed', () =>
  staysAndShows('<p>plot</p><script>addEventListener("load", function () { setTimeout(function () { var t = Date.now(); while (Date.now() - t < 7000) {} }, 0); });</script>', {expectText: 'plot'}));

const expectStaysInDocument = async (page, label) => {
  const handle = (await page.$$('#cells iframe'))[0];
  const inner = await handle.contentFrame();
  const href = await inner.evaluate(() => location.href);
  assert.match(href, /^about:srcdoc/, label + ': its document is its own: ' + href);
  assert.equal(await inner.evaluate(() => !!document.getElementById('host-marker')), false, label + ': the page is not in the frame');
  assert.deepEqual(requests.filter(url => url !== '/' && url !== '/renderer.js'), [], label + ': no request reached the server: ' + JSON.stringify(requests));
};

await check('a link in an svg (xlink:href="#s") stays in the document', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<svg width="200" height="40" xmlns:xlink="http://www.w3.org/1999/xlink"><a id="a" xlink:href="#s"><text x="5" y="20">go</text></a></svg><div style="height:400px"></div><h2 id="s">section</h2>'));
  await frameOf(page);
  requests.length = 0;
  const box = await (await page.$('#cells iframe')).boundingBox();
  await page.mouse.click(box.x + 10, box.y + 18);
  await page.waitForTimeout(1500);
  await expectStaysInDocument(page, 'svg');
  assert.equal(await frameCount(page), 1);
  await context.close();
});

await check('a link inside a shadow root (href="#s") stays in the document', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<div id="h"></div><div style="height:400px"></div><h2 id="s">section</h2><script>var r = document.getElementById("h").attachShadow({mode: "open"}); r.innerHTML = "<a href=\\"#s\\" style=\\"display:block;height:30px\\">go</a>";</script>'));
  await frameOf(page);
  requests.length = 0;
  const box = await (await page.$('#cells iframe')).boundingBox();
  await page.mouse.click(box.x + 10, box.y + 10);
  await page.waitForTimeout(1500);
  await expectStaysInDocument(page, 'shadow');
  await context.close();
});

await check('a link to #part works as in a page: :target applies and hashchange fires', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<style>.p{display:none}.p:target{display:block}</style><a id="a" href="#t2">tab 2</a><div class="p" id="t2">SECOND</div><script>window.changes = 0; addEventListener("hashchange", function () { changes++; });</script>'));
  const {frame} = await frameOf(page);
  requests.length = 0;
  await frame.click('#a');
  await page.waitForTimeout(800);
  const seen = await frame.evaluate(() => ({display: getComputedStyle(document.getElementById('t2')).display, hash: location.hash, changes: window.changes}));
  assert.deepEqual(seen, {display: 'block', hash: '#t2', changes: 1});
  await expectStaysInDocument(page, 'target');
  await context.close();
});

await check('a relative link never loads the site of the page into the frame', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<a id="a" href="page2.html" style="display:block;width:200px;height:40px">next</a>'));
  await frameOf(page);
  requests.length = 0;
  const box = await (await page.$('#cells iframe')).boundingBox();
  await page.mouse.click(box.x + 20, box.y + 10);
  await page.waitForTimeout(1500);
  // It resolves to nothing the frame may load (the base is about:srcdoc): no request reaches the server, and the host page is not in the frame.
  assert.deepEqual(requests.filter(url => url !== '/' && url !== '/renderer.js'), [], 'no request: ' + JSON.stringify(requests));
  const inner = await (await page.$('#cells iframe')).contentFrame();
  assert.equal(await inner.evaluate(() => !!document.getElementById('host-marker')), false);
  // Chromium takes the link as a navigation to about:blank#blocked, and the frame is removed as for any link out of it;
  // Firefox and WebKit do nothing with it, and the frame stays in its own document. Never the host site.
  await page.waitForTimeout(STAYS_MS);
  assert.deepEqual(requests.filter(url => url !== '/' && url !== '/renderer.js'), []);
  if (await frameCount(page) === 1) {
    const here = await (await page.$('#cells iframe')).contentFrame();
    assert.match(await here.evaluate(() => location.href), /^about:srcdoc/);
  } else {
    assert.match(await page.evaluate(() => document.getElementById('cells').textContent), /stopped responding or left its frame/);
  }
  await context.close();
});

await check('the frame document has its own base: the policy allows nothing but about: for it', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<base href="https://elsewhere.invalid/"><a id="a" href="#x">x</a><script>window.baseNow = document.baseURI;</script>'));
  const {frame} = await frameOf(page);
  assert.match(await frame.evaluate(() => window.baseNow), /^about:srcdoc/, 'a base of the cell is refused');
  await context.close();
});

await check('a frame that navigates to a response that never finishes is removed', async () => {
  const {context, page} = await open();
  await page.evaluate(h => render(h), '<script>addEventListener("load", function () { setTimeout(function () { location.href = "' + origin + '/hang"; }, 300); });</script>');
  await page.waitForFunction(() => document.querySelectorAll('#cells iframe').length === 0, null, {timeout: 25000});
  assert.match(await page.evaluate(() => document.getElementById('cells').textContent), /stopped responding or left its frame/);
  await context.close();
});

await check('a frame cannot keep itself alive by answering a ping that was never sent, and then navigating away', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<script>var T = /var N=\'([0-9a-f]+)\'/.exec(document.scripts[0].textContent)[1];' +
    'parent.postMessage({protocol: "qpyodide-html-output", version: 1, type: "ready", id: 1e9, token: T}, "*");' +
    'parent.postMessage({protocol: "qpyodide-html-output", version: 1, type: "size", height: 777, token: T, id: 1e9}, "*");' +
    'setTimeout(function () { location.href = "about:blank#gone"; }, 300);</script>'));
  await page.waitForFunction(() => document.querySelectorAll('#cells iframe').length === 0, null, {timeout: 20000});
  assert.match(await page.evaluate(() => document.getElementById('cells').textContent), /stopped responding or left its frame/);
  await context.close();
});

for (const [name, html] of [
  ['location set after the document has loaded', '<script>setTimeout(function () { location.href = "about:blank#x"; }, 50);</script>'],
  ['location set while the document is parsed', '<p>before</p><script>location.href = "about:blank";</script><p>after</p>'],
  ['location set to a data: document while the document is parsed', '<script>location.href = "data:text/html,<p>gone</p>";</script>'],
  ['a meta refresh', '<meta http-equiv="refresh" content="0;url=about:blank"><p>refresh</p>'],
  ['a link to another page, clicked', '<a id="a" href="about:blank">away</a><script>addEventListener("load", function () { setTimeout(function () { document.getElementById("a").click(); }, 50); });</script>'],
]) {
  await check('a frame that navigates itself is removed: ' + name, async () => {
    const {context, page} = await open();
    await page.evaluate(h => render(h), html);
    await page.waitForFunction(() => document.querySelectorAll('#cells iframe').length === 0, null, {timeout: 12000});
    assert.match(await page.evaluate(() => document.getElementById('cells').textContent), /stopped responding or left its frame/);
    assert.equal(await page.evaluate(() => location.href), origin + '/');
    await context.close();
  });
}

await check('a long table is not cut off: the frame stops growing at its limit and scrolls', async () => {
  const {context, page} = await open();
  let rows = '';
  for (let i = 1; i <= 2000; i++) rows += `<tr><td>row ${i}</td><td>value</td></tr>`;
  await page.evaluate(html => render(html), `<table style="border-collapse:collapse" id="long">${rows}</table>`);
  const {handle, frame} = await frameOf(page);
  await page.waitForFunction(() => document.querySelector('#cells iframe').getBoundingClientRect().height === 10000, null, {timeout: 10000});
  const inner = await frame.evaluate(() => ({content: document.documentElement.scrollHeight, view: innerHeight, overflow: getComputedStyle(document.documentElement).overflowY}));
  assert.ok(inner.content > inner.view, 'the content is taller than the frame: ' + JSON.stringify(inner));
  assert.ok(/auto|scroll/.test(inner.overflow), 'the frame scrolls: ' + inner.overflow);
  // Scrolling by the wheel (what a reader does) reaches the end: the last row.
  await page.evaluate(() => document.querySelector('#cells iframe').scrollIntoView({block: 'start'}));
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + 40, box.y + 40);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 100000);
  await page.waitForTimeout(300);
  const scrolled = await frame.evaluate(() => ({top: document.scrollingElement.scrollTop, last: document.querySelector('#long tr:last-child').getBoundingClientRect().bottom, view: innerHeight}));
  assert.ok(scrolled.top > 0, 'the wheel scrolled the frame: ' + JSON.stringify(scrolled));
  assert.ok(scrolled.last <= scrolled.view + 1, 'the last row is reachable: ' + JSON.stringify(scrolled));
  await context.close();
});

await check('a wide table scrolls sideways inside the frame without hiding the last line', async () => {
  const {context, page} = await open();
  await page.evaluate(() => render('<table id="wide"><tr>' + '<td style="min-width:120px">cell</td>'.repeat(40) + '</tr><tr><td id="below">below</td></tr></table>'));
  const {frame} = await frameOf(page);
  await page.waitForTimeout(500);
  const sizes = await frame.evaluate(() => ({wide: document.documentElement.scrollWidth > innerWidth, below: document.getElementById('below').getBoundingClientRect().bottom, view: innerHeight}));
  assert.ok(sizes.wide, 'wider than the frame');
  assert.ok(sizes.below <= sizes.view, 'the last line is inside the frame: ' + JSON.stringify(sizes));
  await context.close();
});

await check('a real matplotlib animation player (to_jshtml) runs in the frame, with icons on its buttons', async () => {
  const run = spawnSync('python3', ['-c', 'import matplotlib; matplotlib.use("Agg")\nfrom matplotlib import animation, pyplot as plt\nfig, ax = plt.subplots(figsize=(2,2))\nline, = ax.plot([0,1],[0,1])\nani = animation.FuncAnimation(fig, lambda i: line.set_ydata([0,i/3]), frames=4, interval=50)\nprint(ani.to_jshtml())'], {encoding: 'utf8', maxBuffer: 64 << 20});
  if (run.status !== 0 && process.env.CI) throw new Error('matplotlib is required in CI: ' + run.stderr);
  if (run.status !== 0) { console.log('     skipped: matplotlib is not installed here'); return; }
  const {context, page} = await open();
  await page.evaluate(html => render(html), run.stdout.trim());
  const {frame} = await frameOf(page);
  await frame.waitForSelector('img, canvas', {timeout: 10000});
  await frame.waitForFunction(() => document.querySelector('button, input[type=button]') !== null, null, {timeout: 10000});
  assert.ok(await heightOf(page) > 150, 'the frame grew to the player');
  // The icons: the player draws them with Font Awesome classes (a CDN stylesheet the policy refuses); the
  // frame's own stylesheet draws them. 9 buttons, each with a visible, different icon.
  const buttons = frame.locator('.anim-buttons button');
  assert.equal(await buttons.count(), 9);
  const icons = await frame.evaluate(() => [...document.querySelectorAll('.anim-buttons button i')].map(i => ({
    classes: i.className, width: i.getBoundingClientRect().width, height: i.getBoundingClientRect().height,
    image: getComputedStyle(i, '::before').backgroundImage.slice(0, 40), content: getComputedStyle(i, '::before').content,
  })));
  for (const icon of icons) {
    assert.ok(icon.width >= 8 && icon.height >= 8, 'a rendered icon: ' + JSON.stringify(icon));
    assert.match(icon.image, /^url\("data:image\/svg\+xml/, 'drawn by the frame: ' + JSON.stringify(icon));
  }
  assert.equal(new Set(icons.map(icon => icon.classes)).size, 9, 'nine different icons');
  // Pixels: each button looks different from the same button without its icon, and the 9 differ from each other.
  const shots = [];
  for (let i = 0; i < 9; i++) shots.push((await buttons.nth(i).screenshot()).toString('base64'));
  await frame.evaluate(() => document.querySelectorAll('.anim-buttons button i').forEach(i => { i.style.visibility = 'hidden'; }));
  for (let i = 0; i < 9; i++) assert.notEqual((await buttons.nth(i).screenshot()).toString('base64'), shots[i], 'button ' + i + ' has an icon');
  assert.equal(new Set(shots).size, 9, 'nine different pictures');
  assert.equal(await frame.locator('.qpyodide-csp-note').count(), 0, 'no note: the stylesheet it asks for is replaced by the icons');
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

// A frame in a process of its own (Chromium's site isolation for sandboxed frames, which the browsers are moving to):
// a frame that is busy no longer blocks the page, so the pings are sent while it is. Up to ten seconds of work is
// answered afterwards; a frame that does not answer for ten seconds is taken out, which is the documented limit.
if (engine === 'chromium') {
  const isolated = await playwright.chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), args: ['--enable-features=IsolateSandboxedIframes', '--site-per-process']});
  await check('in a process of its own, a frame busy for 7 s is not removed', async () => {
    const {context, page} = await open(false, isolated);
    await page.evaluate(h => render(h), '<p>plot</p><script>addEventListener("load", function () { setTimeout(function () { var t = Date.now(); while (Date.now() - t < 7000) {} }, 0); });</script>');
    await frameOf(page);
    await page.waitForTimeout(STAYS_MS);
    assert.equal(await frameCount(page), 1);
    await context.close();
  });
  await check('in a process of its own, a frame that does not answer for ten pings is removed, and the cell says it stopped responding', async () => {
    const {context, page} = await open(false, isolated);
    await page.evaluate(h => render(h), '<p>plot</p><script>addEventListener("load", function () { setTimeout(function () { var t = Date.now(); while (Date.now() - t < 16000) {} }, 0); });</script>');
    await page.waitForFunction(() => document.querySelectorAll('#cells iframe').length === 0, null, {timeout: 25000});
    assert.match(await page.evaluate(() => document.getElementById('cells').textContent), /stopped responding or left its frame/);
    await context.close();
  });
  await isolated.close();
}

await browser.close();
server.closeAllConnections();
server.close();
if (failures.length) { console.log(failures.length + ' failed'); process.exit(1); }
console.log('HTML output browser test passed.');
