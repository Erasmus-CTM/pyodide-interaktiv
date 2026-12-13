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
const size = (height, token, id) => ({protocol: 'qpyodide-html-output', version: 1, type: 'size', height, token, id});
// A load of the frame as the page sees it, and the id of the ping that answers it (jsdom may load the document itself too).
async function loaded(w, frame) {
  const pings = [];
  frame.contentWindow.postMessage = data => pings.push(data);
  await new Promise(resolve => setTimeout(resolve, 200));
  frame.dispatchEvent(new w.Event('load'));
  return pings[pings.length - 1].id;
}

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
  for (const rule of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri about:", "frame-src 'none'", "object-src 'none'"]) {
    assert.ok(policy[1].includes(rule), rule);
  }
  assert.doesNotMatch(policy[1], /https?:|\*/);
  // The base of the frame document: after the policy (which has to apply to it), before the script and the cell's HTML.
  const base = doc.indexOf('<base href="about:srcdoc">');
  assert.ok(base > doc.indexOf(policy[0]) && base < doc.indexOf('<script>') && base < doc.indexOf('learner-marker'), 'the base comes right after the policy');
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
  const id = await loaded(w, one);
  await loaded(w, two);
  message(w, size(321, token, id), one.contentWindow);
  assert.equal(one.style.height, '321px');
  assert.equal(two.style.height, start, 'the other frame is not resized');
  // Forged: from the page itself, from another window, from an origin that is not opaque, without the token or with another.
  message(w, size(900, token, id), w);
  const stranger = new JSDOM('').window;
  message(w, size(900, token, id), stranger);
  stranger.close();
  message(w, size(900, token, id), one.contentWindow, 'https://exam.invalid');
  message(w, size(900, token, id), undefined);
  message(w, size(900, undefined, id), one.contentWindow);
  message(w, size(900, tokenOf(two), id), one.contentWindow);
  message(w, size(900, 'x'.repeat(32), id), one.contentWindow);
  assert.equal(one.style.height, '321px');
  // Malformed.
  for (const bad of [{...size(9, token, id), protocol: 'other'}, {...size(9, token, id), version: 2}, {...size(9, token, id), type: 'navigate'}, size('9', token, id), size(NaN, token, id), size(Infinity, token, id), size(-1, token, id), null, 'size', [size(9, token, id)]]) {
    message(w, bad, one.contentWindow);
  }
  assert.equal(one.style.height, '321px');
  message(w, size(1e9, token, id), one.contentWindow);
  assert.equal(one.style.height, '10000px');
  dom.window.close();
});

// A clock of the test's own for the page's timers (the pings go every second for ten seconds).
function clock(w) {
  const timers = [];
  let now = 0;
  w.setTimeout = (fn, ms) => { timers.push({fn, at: now + ms}); };
  return {
    advance(ms) {
      const end = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > end) break;
        const next = timers.shift();
        now = next.at;
        next.fn();
      }
      now = end;
    },
  };
}
async function watched() {
  const {dom, w, target} = page();
  const time = clock(w);
  await w.qpyodideRenderHtmlOutput(target, 'a');
  const frame = target.querySelector('iframe');
  const pings = [];
  frame.contentWindow.postMessage = data => pings.push(data);
  const token = tokenOf(frame);
  const load = () => frame.dispatchEvent(new w.Event('load'));
  const ready = (id, {source = frame.contentWindow, tokenText = token} = {}) => message(w, {protocol: 'qpyodide-html-output', version: 1, type: 'ready', id, token: tokenText}, source);
  await new Promise(resolve => setImmediate(resolve));
  return {dom, w, target, time, frame, pings, token, load, ready};
}

test('the frame is pinged after every load, again every second, and answers to the current id keep it', async () => {
  const {dom, target, time, pings, load, ready} = await watched();
  const before = pings.length;
  load();
  assert.equal(pings.length, before + 1);
  const id = pings[before].id;
  assert.equal(JSON.stringify(pings[before]), JSON.stringify({protocol: 'qpyodide-html-output', version: 1, type: 'ping', id}));
  assert.ok(Number.isInteger(id) && id >= 1);
  time.advance(2500);
  assert.equal(pings.length, before + 3, 'pinged again each second while unanswered');
  assert.ok(pings.slice(before).every(ping => ping.id === id));
  ready(id);
  time.advance(30000);
  assert.equal(pings.length, before + 3, 'no more pings once answered');
  assert.equal(target.querySelectorAll('iframe').length, 1, 'answered, so it stays');
  dom.window.close();
});

test('a load that nothing answers removes the frame after ten pings, not on the first missed one', async () => {
  const {dom, target, time, pings, load} = await watched();
  const before = pings.length;
  load();
  time.advance(9000);
  assert.equal(target.querySelectorAll('iframe').length, 1, 'still there after 9 s: a busy frame is given time');
  assert.equal(pings.length - before, 10, 'one ping a second');
  time.advance(1500);
  assert.equal(target.querySelectorAll('iframe').length, 0, 'removed');
  assert.equal(pings.length - before, 10, 'removed after the tenth, not pinged again');
  assert.match(target.textContent, /stopped responding or left its frame/);
  dom.window.close();
});

test('a frame that was busy and answers late (after 8 s) stays', async () => {
  const {dom, target, time, pings, load, ready} = await watched();
  const before = pings.length;
  load();
  time.advance(8000);
  ready(pings[before].id);
  time.advance(60000);
  assert.equal(target.querySelectorAll('iframe').length, 1);
  dom.window.close();
});

test('only an answer to the current load counts: forged, stale, early and out-of-turn ids do not', async () => {
  const {dom, w, target, time, frame, pings, token, load, ready} = await watched();
  const before = pings.length;
  // An answer made up ahead of any ping (a hostile document that pre-answers a huge id, then navigates).
  ready(1e9);
  load();
  const id = pings[before].id;
  assert.ok(id < 1e9);
  load();                                   // the frame navigated: a new load with the next id
  assert.equal(pings[pings.length - 1].id, id + 1);
  ready(id);                                // a late answer of the earlier document
  ready(1e9);
  ready(id + 1, {tokenText: 'x'.repeat(32)});
  ready(id + 1, {source: w});
  ready(String(id + 1));
  ready(undefined);
  time.advance(11000);
  assert.equal(target.querySelectorAll('iframe').length, 0, 'removed: nothing answered the current load');
  dom.window.close();
});

test('a frame that says it is leaving is pinged with a new id, and removed when nothing answers (a navigation without a load event)', async () => {
  const {dom, w, target, time, frame, pings, token, load, ready} = await watched();
  const before = pings.length;
  load();
  const id = pings[before].id;
  ready(id);
  time.advance(5000);
  const leaving = (extra = {}, source = frame.contentWindow) => message(w, {protocol: 'qpyodide-html-output', version: 1, type: 'leaving', token, id: id, ...extra}, source);
  // Forged: wrong id, wrong token, not from the frame.
  leaving({id: id + 5}); leaving({token: 'x'.repeat(32)}); leaving({}, w);
  assert.equal(pings.length, before + 1, 'no new ping for a message that does not count');
  leaving();
  assert.equal(pings.length, before + 2, 'pinged at once');
  assert.equal(pings[before + 1].id, id + 1, 'with a new id');
  time.advance(9000);
  assert.equal(target.querySelectorAll('iframe').length, 1, 'given ten seconds');
  time.advance(2000);
  assert.equal(target.querySelectorAll('iframe').length, 0, 'removed: nothing answered');
  dom.window.close();
});

test('a frame that says it is leaving and whose next document answers stays', async () => {
  const {dom, target, time, pings, token, load, ready, w, frame} = await watched();
  const before = pings.length;
  load();
  ready(pings[before].id);
  // The window of a document that is being unloaded is no longer reported as the source (null in Chromium).
  message(w, {protocol: 'qpyodide-html-output', version: 1, type: 'leaving', token, id: pings[before].id}, undefined);
  const next = pings[pings.length - 1].id;
  time.advance(3000);
  ready(next);
  time.advance(60000);
  assert.equal(target.querySelectorAll('iframe').length, 1);
  dom.window.close();
});

test('a size needs the id of the current load as well', async () => {
  const {dom, w, target, frame, pings, token, load} = await watched();
  const before = pings.length;
  load();
  const id = pings[before].id;
  const start = frame.style.height;
  message(w, size(333, token), frame.contentWindow);
  message(w, {...size(333, token), id: id + 1}, frame.contentWindow);
  message(w, {...size(333, token), id: 1e9}, frame.contentWindow);
  message(w, {...size(333, token), id: String(id)}, frame.contentWindow);
  assert.equal(frame.style.height, start, 'a size without the id, or with another one, is ignored');
  message(w, {...size(333, token), id}, frame.contentWindow);
  assert.equal(frame.style.height, '333px');
  dom.window.close();
});

test('the frame document answers pings, reports sizes with the token, notes refused loads and carries icons for the player', async () => {
  const {dom, w, target} = page();
  await w.qpyodideRenderHtmlOutput(target, '<p>x</p>');
  const doc = target.querySelector('iframe').srcdoc;
  const token = tokenOf(target.querySelector('iframe'));
  assert.ok(doc.includes("type==='ping'") && doc.includes("ID=d.id") && doc.includes("post({type:'ready'})") && doc.includes('m.id=ID'));
  assert.ok(doc.includes('m.token=N'));
  assert.ok(doc.includes("addEventListener('pagehide',onhide)") && doc.includes("post({type:'leaving'})"), 'says so when its document is unloaded');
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
