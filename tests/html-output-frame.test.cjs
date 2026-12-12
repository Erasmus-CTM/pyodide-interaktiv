// A cell's HTML return value is shown in a sandboxed frame, never in the page
// (audit part 2, F13). Structure and message handling in jsdom; the behaviour of
// scripts in the frame, in Chromium: tests/browser/html-output.mjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const FILE = path.join(__dirname, '../_extensions/pyodide-interaktiv/qpyodide-cell-classes.js');
function page({exam = false} = {}) {
  const dom = new JSDOM('<main></main>', {url: 'https://exam.invalid/page.html', runScripts: 'outside-only'});
  const w = dom.window;
  if (exam) w.qpyodideExamOutput = true;
  w.eval(fs.readFileSync(FILE, 'utf8'));
  return {dom, w, target: w.document.querySelector('main')};
}
const PAYLOAD = '<div id="learner-marker"><img src="x" onerror="1"><script>window.top.ran = 1</script></div>';
const message = (w, data, source, origin = 'null') => w.dispatchEvent(new w.MessageEvent('message', {data, source, origin}));
const tokenOf = frame => /var N='([0-9a-f]{32})'/.exec(frame.srcdoc)[1];
const size = (height, token) => ({protocol: 'qpyodide-html-output', version: 1, type: 'size', height, token});

test('HTML output is a sandboxed frame without allow-same-origin, and nothing of it enters the page', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, PAYLOAD);
  const frames = target.querySelectorAll('iframe');
  assert.equal(frames.length, 1);
  const frame = frames[0];
  assert.equal(frame.getAttribute('sandbox'), 'allow-scripts');
  assert.deepEqual(frame.getAttribute('sandbox').split(/\s+/), ['allow-scripts']);
  assert.equal(frame.hasAttribute('src'), false);
  // The page's DOM holds the frame and its wrapper, not a node of the cell's HTML.
  assert.equal(w.document.getElementById('learner-marker'), null);
  assert.equal(target.querySelector('script, img, #learner-marker'), null);
  assert.equal(target.textContent, '');
  assert.equal(w.top.ran, undefined);
  dom.window.close();
});

test('the frame document carries a policy that allows no network and no navigation, ahead of the cell HTML', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, PAYLOAD);
  const doc = target.querySelector('iframe').srcdoc;
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(doc);
  assert.ok(policy, 'a policy');
  assert.ok(doc.indexOf(policy[0]) < doc.indexOf('learner-marker'));
  for (const rule of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-src 'none'", "object-src 'none'"]) {
    assert.ok(policy[1].includes(rule), rule);
  }
  assert.doesNotMatch(policy[1], /https?:|\*/);
  assert.ok(doc.indexOf('<script>') < doc.indexOf('learner-marker'), 'the size report comes first');
  assert.ok(doc.includes(PAYLOAD));
  dom.window.close();
});

test('a size counts only from the frame that made it, in the opaque origin, with its token, and is clamped', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, 'a');
  await w.qpyodideRenderHtmlOutput(target, 'b');
  const [one, two] = target.querySelectorAll('iframe');
  const token = tokenOf(one);
  assert.notEqual(token, tokenOf(two), 'a token of its own for each frame');
  const start = one.style.height;
  message(w, size(321, token), one.contentWindow);
  assert.equal(one.style.height, '321px');
  assert.equal(two.style.height, start, 'the other frame is not resized');
  // Forged: from the page itself, from another window, from an origin that is not opaque, without the token or with another.
  message(w, size(900, token), w);
  const stranger = new JSDOM('').window;
  message(w, size(900, token), stranger);
  stranger.close();
  message(w, size(900, token), one.contentWindow, 'https://exam.invalid');
  message(w, size(900, token), undefined);
  message(w, size(900), one.contentWindow);
  message(w, size(900, tokenOf(two)), one.contentWindow);
  message(w, size(900, 'x'.repeat(32)), one.contentWindow);
  assert.equal(one.style.height, '321px');
  // Malformed.
  for (const bad of [{...size(9, token), protocol: 'other'}, {...size(9, token), version: 2}, {...size(9, token), type: 'navigate'}, size('9', token), size(NaN, token), size(Infinity, token), size(-1, token), null, 'size', [size(9, token)]]) {
    message(w, bad, one.contentWindow);
  }
  assert.equal(one.style.height, '321px');
  message(w, size(1e9, token), one.contentWindow);
  assert.equal(one.style.height, '10000px');
  dom.window.close();
});

test('the frame is pinged after every load, and a load that nothing answers removes the frame', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, 'a');
  const frame = target.querySelector('iframe');
  const token = tokenOf(frame);
  const pings = [];
  frame.contentWindow.postMessage = data => pings.push(data);
  const ready = (id, source = frame.contentWindow, tokenText = token) => message(w, {protocol: 'qpyodide-html-output', version: 1, type: 'ready', id, token: tokenText}, source);
  await new Promise(resolve => setTimeout(resolve, 200));   // jsdom may load the document itself
  for (const ping of pings) ready(ping.id);
  const before = pings.length;
  // A load: the page pings with the next id; the frame's answer is "ready" with that id and its token.
  frame.dispatchEvent(new w.Event('load'));
  assert.equal(pings.length, before + 1);
  const id = pings[before].id;
  assert.equal(JSON.stringify(pings[before]), JSON.stringify({protocol: 'qpyodide-html-output', version: 1, type: 'ping', id}));
  assert.ok(Number.isInteger(id) && id >= 1);
  ready(id);
  // A second load (the frame navigated): pinged again; only forged answers come (no token, or not from the frame).
  frame.dispatchEvent(new w.Event('load'));
  assert.equal(pings.length, before + 2);
  assert.equal(pings[before + 1].id, id + 1);
  ready(id + 1, frame.contentWindow, 'x'.repeat(32));
  ready(id + 1, w);
  ready(String(id + 1));
  await new Promise(resolve => setTimeout(resolve, 3200));
  assert.equal(target.querySelectorAll('iframe').length, 0, 'removed');
  assert.match(target.textContent, /tried to leave its frame/);
  dom.window.close();
});

test('answers to pings may arrive out of order: the latest one answered counts', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, 'a');
  const frame = target.querySelector('iframe');
  const token = tokenOf(frame);
  const pings = [];
  frame.contentWindow.postMessage = data => pings.push(data);
  await new Promise(resolve => setTimeout(resolve, 200));
  const before = pings.length;
  frame.dispatchEvent(new w.Event('load'));
  frame.dispatchEvent(new w.Event('load'));
  const [first, second] = [pings[before].id, pings[before + 1].id];
  for (const id of [second, first]) message(w, {protocol: 'qpyodide-html-output', version: 1, type: 'ready', id, token}, frame.contentWindow);
  for (let id = 1; id < first; id++) message(w, {protocol: 'qpyodide-html-output', version: 1, type: 'ready', id, token}, frame.contentWindow);
  await new Promise(resolve => setTimeout(resolve, 3200));
  assert.equal(target.querySelectorAll('iframe').length, 1, 'answered, so it stays');
  dom.window.close();
});

test('the frame document answers pings, reports sizes with the token, notes refused loads and carries icons for the player', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, '<p>x</p>');
  const doc = target.querySelector('iframe').srcdoc;
  const token = tokenOf(target.querySelector('iframe'));
  assert.ok(doc.includes("type==='ping'") && doc.includes("post({type:'ready',id:d.id})"));
  assert.ok(doc.includes('m.token=N'));
  assert.ok(doc.includes("securitypolicyviolation") && doc.includes('External resources are not loaded; include libraries inline.'));
  for (const name of ['play', 'pause', 'step-forward', 'step-backward', 'fast-forward', 'fast-backward', 'plus', 'minus']) {
    assert.ok(doc.includes('.fa-' + name + '::before{background-image:url("data:image/svg+xml,'), name);
  }
  assert.ok(doc.includes('.fa-flip-horizontal{transform:scaleX(-1)}'));
  assert.doesNotMatch(doc.slice(0, doc.indexOf('<body>')), /https?:/);
  assert.ok(token.length === 32);
  dom.window.close();
});

test('exam output mode shows the HTML as literal text: no frame, no element', async () => {
  const {dom, w, target} = page({exam: true});
  await w.qpyodideRenderHtmlOutput(target, PAYLOAD);
  assert.equal(target.textContent, PAYLOAD);
  assert.equal(target.querySelector('iframe, script, img, div'), null);
  assert.equal(target.children.length, 1);
  assert.equal(target.firstElementChild.tagName, 'PRE');
  dom.window.close();
});
