/* Shared CTM layout lifecycle (ctm-libs) — AGPL-3.0-or-later. */
(function (root) {
  'use strict';
  if (root.CTMLayout) return;

  // Shared UI may initialize once its complete build-time content is parsed.
  var parsed = false, waiting = [], parserObserver = null;
  function contentParsed() {
    if (document.getElementById('ctm-layout-ready')) return true;
    var manifest = document.getElementById('ctm-store-manifest');
    if (!manifest) return false;
    try { JSON.parse(manifest.textContent); return true; } catch (error) { return false; }
  }
  function release(force) {
    if (parsed || (!force && !contentParsed())) return;
    parsed = true;
    if (parserObserver) parserObserver.disconnect();
    waiting.splice(0).forEach(function (callback) { root.queueMicrotask(callback); });
  }
  function ready(callback) {
    if (typeof callback !== 'function') throw new TypeError('CTMLayout.ready needs a function');
    // Preserve the existing immediate initialization path for late scripts.
    if (document.readyState !== 'loading') { callback(); return; }
    if (parsed) { root.queueMicrotask(callback); return; }
    waiting.push(callback);
    if (!parserObserver && typeof root.MutationObserver === 'function') {
      parserObserver = new root.MutationObserver(function () { release(false); });
      // The HTML parser can append streamed script text to an existing node.
      parserObserver.observe(document, {childList: true, characterData: true, subtree: true});
    }
    release(false);
  }
  document.addEventListener('DOMContentLoaded', function () { release(true); }, {once: true});

  // One pending rendering-phase task. Notifications update captured state;
  // they never perform layout inside native ResizeObserver delivery.
  function task(callback) {
    var pending = null, disposed = false;
    return {
      schedule: function () {
        if (disposed || pending !== null) return;
        pending = root.requestAnimationFrame(function () {
          pending = null;
          if (!disposed) callback();
        });
      },
      dispose: function () {
        disposed = true;
        if (pending !== null) root.cancelAnimationFrame(pending);
        pending = null;
      }
    };
  }

  var EXERCISE = ':is([data-ctm-component], .ai-feedback-activity, [id^="qpyodide-insertion-location"])';

  // reveal.js gives the only picture of a slide the room that the rest leaves. Next to a long exercise that is none, so the
  // picture keeps some and the slide scrolls.
  function keepPictures() {
    var config = root.Reveal.getConfig(), least = .2 * config.height;
    function keep(picture) {
      if (!(parseFloat(picture.style.height) < least)) return;
      var width = picture.naturalWidth || picture.videoWidth, height = picture.naturalHeight || picture.videoHeight;
      var scale = width && height ? Math.min(config.width / width, least / height) : 0;
      var size = [scale ? width * scale : config.width, scale ? height * scale : least].map(Math.round);
      if (parseFloat(picture.style.height) === size[1]) return;  // a wide picture is lower than that
      picture.style.width = size[0] + 'px';
      picture.style.height = size[1] + 'px';
    }
    // reveal.js does not tell each time that it has laid out the slides.
    var observer = new root.MutationObserver(function (changes) { changes.forEach(function (change) { keep(change.target); }); });
    document.querySelectorAll('.reveal .slides section:has(' + EXERCISE + ') > :is(.r-stretch, .stretch)').forEach(function (picture) {
      observer.observe(picture, {attributes: true, attributeFilter: ['style']});
      keep(picture);
    });
  }

  // reveal.js listens to the keys of the whole page, and Space goes to the next slide. A key that an exercise has used, and
  // Space on a button of one, are not for the slides. The other keys still move them, also after a click on a button.
  function keepKeys() {
    var config = root.Reveal.getConfig(), before = config.keyboardCondition;
    if (before === 'focused') return;
    config.keyboardCondition = function (event) {
      var target = event.target;
      if (target && target.closest && target.closest(EXERCISE + ', .ctm-settings-toolbar, .ctm-modes, .ctm-reveal') &&
          (event.defaultPrevented || target.matches('select') || (event.key === ' ' && target.closest('button, summary, [role="button"]')))) return false;
      return typeof before === 'function' ? before(event) : true;
    };
  }

  // reveal.js places a slide once. When an exercise on it grows, for example with an explanation, it has to do so again.
  function followSlides() {
    var deck = root.Reveal;
    if (typeof root.ResizeObserver !== 'function' || !document.querySelector('.reveal .slides')) return;
    if (!deck || !deck.isReady) {
      // Its script can stand below the exercises.
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', followSlides, {once: true});
      return;
    }
    function start() {
      var layout = task(function () { deck.layout(); });
      var observer = new root.ResizeObserver(layout.schedule);
      document.querySelectorAll('.reveal .slides ' + EXERCISE).forEach(function (exercise) { observer.observe(exercise); });
      keepPictures();
      keepKeys();
    }
    if (deck.isReady()) start();
    else deck.on('ready', start);
  }
  ready(followSlides);

  // Supported Monaco explicit-layout integration. Components retain editor
  // options/model ownership; this owns only fitting and resize observation.
  // Bind during editor construction, outside ResizeObserver delivery.
  function fitEditor(editor, container, options) {
    options = options || {};
    var minimum = options.minHeight || 0, box = null, disposed = false;
    function fit(initial) {
      var height = Math.max(minimum, editor.getContentHeight()) + 'px';
      if (container.style.height !== height) container.style.height = height;
      // A height write gets a fresh content box from the native observer.
      // Retain the latest supplied fractional/untransformed box semantics.
      if (initial) editor.layout();
      else if (box) editor.layout({width: Math.max(5, box.width), height: Math.max(5, box.height)});
      else if (!observer) editor.layout();
    }
    var pending = task(function () { fit(false); });
    var observer = typeof root.ResizeObserver === 'function' ? new root.ResizeObserver(function (entries) {
      if (disposed) return;
      for (var i = 0; i < entries.length; i++) if (entries[i].target === container) {
        box = {width: entries[i].contentRect.width, height: entries[i].contentRect.height};
      }
      pending.schedule();
    }) : null;
    var content = editor.onDidContentSizeChange(function () { pending.schedule(); });
    function onResize() { pending.schedule(); }
    if (observer) observer.observe(container);
    else root.addEventListener('resize', onResize);
    var disposal = typeof editor.onDidDispose === 'function' ? editor.onDidDispose(dispose) : null;
    function dispose() {
      if (disposed) return;
      disposed = true;
      pending.dispose();
      if (observer) observer.disconnect();
      else root.removeEventListener('resize', onResize);
      if (content) content.dispose();
      if (disposal) disposal.dispose();
    }
    // Preserve the components' initial construction-time geometry. Later
    // resize/content notifications use the frame task instead.
    fit(true);
    return {request: function () { pending.schedule(); }, dispose: dispose};
  }

  root.CTMLayout = {version: 1, ready: ready, task: task, fitEditor: fitEditor};
})(window);
