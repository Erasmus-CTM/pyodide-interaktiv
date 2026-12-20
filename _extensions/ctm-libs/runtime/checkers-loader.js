/* ctm-libs runtime/checkers-loader.js — AGPL-3.0-or-later.
 * Runs ctm-checkers' STACK engine (ctm-checkers-stack.js, the page's
 * CTMCheckersStack) from one download and gives workers the same bytes.
 *
 * ctm.checkers.use("stack") writes the engine's tag as a data block, which the
 * browser neither downloads nor runs (its type is no JavaScript type):
 *
 *   <script src="…/ctm-checkers-stack.js"
 *           type="application/x-ctm-payload;global=CTMCheckersStack;sha256=<the wheel's SHA-256 in checkers.json>">
 *
 * and this script (HTML dependency ctm-checkers-loader, right after it)
 * downloads the file once, checks that it is the payload checkers.json
 * describes (it names that wheel's SHA-256), and runs it from a blob: URL.
 * CTMCheckersStack.blobURL is then that URL: a worker that starts from it
 * (importScripts) gets the verified bytes without downloading them again,
 * also from a server that forbids caching (Cache-Control: no-store). The
 * blob URL has the page's origin, and the wheel inside is checked again by
 * its install code, as before. CTMCheckersStack.scriptURL is the URL the
 * script ran from (this blob URL), so a worker started from it is served the
 * same way. CTMCheckersStack.fileURL is the file's own URL, for a worker that
 * cannot load the blob: URL. With embed-resources the file is in the page
 * (the block's text): it runs from a blob of that text, and there is no
 * fileURL.
 *
 * When the download or the check fails, or the page forbids blob: scripts,
 * the file runs from its own URL instead, as a plain script would: the page
 * works as before, without blobURL.
 *
 * The engine arrives after the page's own scripts have run. Scripts that
 * components load later with MathExerciseRuntime.loadScript (ctm-stack's
 * backends) wait for it, and MathExerciseRuntime.whenCheckers() resolves when
 * it has run or failed (both read globalThis.__ctmCheckerLoads). */
(function (root) {
  'use strict';
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  var TYPE = 'application/x-ctm-payload';
  // The globals a data block may load: the engine's own name, nothing else.
  var PAYLOADS = {CTMCheckersStack: true};
  var LOAD_TIMEOUT = 180000;
  var loads = root.__ctmCheckerLoads || (root.__ctmCheckerLoads = []);

  // The parameters of the block's type: {global, sha256}.
  function parameters(type) {
    var result = {};
    String(type).split(';').slice(1).forEach(function (part) {
      var at = part.indexOf('=');
      if (at > 0) result[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
    });
    return result;
  }

  // Runs the script at `src` (a blob: URL or the file's own URL) as a page
  // script; resolves when it has run, rejects when it could not load.
  function run(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = function () { resolve(); };
      script.onerror = function () {
        if (typeof script.remove === 'function') script.remove();
        reject(new Error('Failed to load: ' + src));
      };
      (document.head || document.documentElement).appendChild(script);
    });
  }

  function download(url) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller && setTimeout(function () { controller.abort(); }, LOAD_TIMEOUT);
    return root.fetch(url, controller ? {signal: controller.signal} : {}).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
      return response.text();
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  async function load(block, name, sha256) {
    var url = block.src || '';
    var blobURL = null;
    // The file's own URL on the engine, whichever way it ran.
    function keepFileURL() { if (url && root[name]) root[name].fileURL = url; }
    try {
      if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('no wheel SHA-256 to check');
      if (typeof root.fetch !== 'function' || typeof Blob !== 'function' || !root.URL || typeof URL.createObjectURL !== 'function') {
        throw new Error('this browser cannot run it from a blob: URL');
      }
      var text = url ? await download(url) : block.textContent;
      // The payload names its wheel's SHA-256 (sha256: "<hex>"), which its
      // install code checks against the wheel itself.
      if (text.indexOf('"' + sha256 + '"') < 0) throw new Error('the file is not the payload of wheel ' + sha256);
      blobURL = URL.createObjectURL(new Blob([text], {type: 'text/javascript'}));
      await run(blobURL);
      var payload = root[name];
      if (!payload || payload.sha256 !== sha256) throw new Error('the script did not define ' + name + ' for wheel ' + sha256);
      payload.blobURL = blobURL;
      keepFileURL();
      block.setAttribute('data-ctm-state', 'blob');
      return;
    } catch (error) {
      // A script that ran from the blob may keep it as its scriptURL.
      if (blobURL && !root[name]) URL.revokeObjectURL(blobURL);
      if (root[name]) {
        // It ran, but not as the payload checkers.json describes: keep it
        // (the components' own checks report the mismatch), without blobURL.
        console.warn('ctm-libs: ' + name + ' runs without a blob URL: ' + (error && error.message || error));
        keepFileURL();
        block.setAttribute('data-ctm-state', 'loaded');
        return;
      }
      console.warn('ctm-libs: ' + name + ' loads from its own URL: ' + (error && error.message || error));
    }
    try {
      if (!url) throw new Error('no URL');
      await run(url);
      keepFileURL();
      block.setAttribute('data-ctm-state', root[name] ? 'loaded' : 'failed');
    } catch (error) {
      console.error('ctm-libs: ' + name + ' could not load', error);
      block.setAttribute('data-ctm-state', 'failed');
    }
  }

  var blocks = document.querySelectorAll('script[type^="' + TYPE + ';"]');
  for (var i = 0; i < blocks.length; i++) {
    var block = blocks[i], given = parameters(block.getAttribute('type')), name = given.global;
    if (block.hasAttribute('data-ctm-state') || !Object.prototype.hasOwnProperty.call(PAYLOADS, name)) continue;
    // Already on the page (a component's plain script tag): nothing to load.
    if (root[name]) { block.setAttribute('data-ctm-state', 'present'); continue; }
    block.setAttribute('data-ctm-state', 'loading');
    loads.push(load(block, name, String(given.sha256 || '').toLowerCase()));
  }
})(globalThis);
