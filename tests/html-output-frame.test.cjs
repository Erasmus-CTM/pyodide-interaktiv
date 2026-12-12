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
const size = height => ({protocol: 'qpyodide-html-output', version: 1, type: 'size', height});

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

test('a size counts only from the frame that made it, in the opaque origin, and is clamped', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, 'a');
  await w.qpyodideRenderHtmlOutput(target, 'b');
  const [one, two] = target.querySelectorAll('iframe');
  const start = one.style.height;
  message(w, size(321), one.contentWindow);
  assert.equal(one.style.height, '321px');
  assert.equal(two.style.height, start, 'the other frame is not resized');
  // Forged: from the page itself, from another window, from an origin that is not opaque.
  message(w, size(900), w);
  const stranger = new JSDOM('').window;
  message(w, size(900), stranger);
  stranger.close();
  message(w, size(900), one.contentWindow, 'https://exam.invalid');
  message(w, size(900), undefined);
  assert.equal(one.style.height, '321px');
  // Malformed.
  for (const bad of [{...size(9), protocol: 'other'}, {...size(9), version: 2}, {...size(9), type: 'navigate'}, size('9'), size(NaN), size(Infinity), size(-1), null, 'size', [size(9)]]) {
    message(w, bad, one.contentWindow);
  }
  assert.equal(one.style.height, '321px');
  message(w, size(1e9), one.contentWindow);
  assert.equal(one.style.height, '10000px');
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
