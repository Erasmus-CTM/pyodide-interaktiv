/* Shared equivalence reasoning input: an argument written line by line, each line checked as it is typed, as STACK's equiv
 * input shows it. AGPL-3.0-or-later. Editing and presentation only: a consumer owns admission, the CAS and the grade.
 *
 * The widget is a list of single-line text boxes (one step of the argument each) with, under each box, the host's validation of that
 * line. The host reads the lines (`read`), checks them (admission, then Maxima) and gives the verdict back (`setValidation`); the widget
 * never evaluates anything. Validation text is written through textContent only; TeX goes to the host's `renderTeX(element, tex)` (the
 * page's own TeX path, as the drag-and-drop input's `renderContent`), and the markers that STACK writes into its TeX (!OR!, !AND!, !LET!,
 * !SAMEROOTS!, ...) are replaced by the words of the page's language first. This file never sets markup from author, learner or CAS text and
 * attaches no inline handlers.
 *
 * Phones: boxes of 16px or more (no zoom on focus), automatic capitalisation, correction and spell checking off, touch targets of 44px,
 * a new line from a copy of the line before it (the Copy button, Shift+Enter), pasted lines become lines, and the validation of a line keeps
 * its height while the learner types (it dims instead of disappearing), so that nothing below it jumps.
 *
 * The check of a line, setValidation({state, lines, messages}):
 *   state     'valid' | 'invalid' | 'blank' | 'error' (the whole answer)
 *   lines[i]  the i-th NON-EMPTY line: {state: 'valid'|'invalid'|'comment', tex, symbol, domain, message}
 *             (tex: TeX of the line as the CAS displays it; symbol: the TeX of the equivalence sign before it; domain: the TeX of
 *             the natural domain after it; message: text with \(...\) for TeX, or, with `plain: true`, text that is never typeset)
 *   plainMessages  true: the messages about the whole answer are never typeset
 *   messages  messages about the whole answer (the first line, a mix of reasoning by equivalence and by equation)
 */
(function (root) {
  'use strict';
  var VERSION = '0.10.0'; // the version of ctm-libs (_extension.yml), which names the dependency directory; scripts/sync-feedback-defaults.py keeps them equal
  var LIMITS = { lines: 200, chars: 32768, lineChars: 2000, tex: 20000, message: 4000 };
  var has = function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); };
  function fail(message) { throw new Error('equiv-input: ' + message); }
  var counter = 0;

  // ---------------------------------------------------------------- labels (English; hosts pass CTMLocales.table('equiv', lang))
  function sub(text, values) { return text.replace(/\{(\w+)\}/g, function (m, name) { return has(values, name) ? String(values[name]) : m; }); }
  var DEFAULTS = {
    answerLabel: function (name) { return 'Equivalence reasoning answer: ' + name; },
    instructions: 'Write one step of your argument on each line. Enter starts a new line, Shift+Enter starts a new line with a copy of this one, and Backspace on an empty line removes it. The lines are checked when you press the button that checks or validates your answer.',
    lineLabel: function (n, count) { return sub('Line {n} of {count}', { n: n, count: count }); },
    addLine: 'Add a line', copyLine: function (n) { return 'New line with a copy of line ' + n; }, removeLine: function (n) { return 'Remove line ' + n; },
    copyShort: 'Copy', removeShort: 'Remove',
    stateValid: 'valid', stateInvalid: 'not valid', stateComment: 'comment', stateStepWrong: 'valid, but this step does not follow from the line before', blank: 'Nothing is written yet.',
    allValid: function (count) { return count === 1 ? 'The line is valid.' : 'All ' + count + ' lines are valid.'; },
    someInvalid: function (n, message) { return 'Line ' + n + ' is not valid: ' + message; }, someInvalidPlain: function (n) { return 'Line ' + n + ' is not valid.'; },
    answerInvalid: 'The answer is not valid.', answerError: 'The answer could not be checked.',
    added: function (n) { return 'Line ' + n + ' added.'; }, copied: function (n, from) { return 'Line ' + n + ' added, a copy of line ' + from + '.'; },
    removed: function (n) { return 'Line ' + n + ' removed.'; }, lastLine: 'The last line cannot be removed.',
    tooManyLines: function (max) { return 'No more than ' + max + ' lines can be added.'; },
    pasteTooLong: function (max) { return 'Nothing was pasted. Each line can have up to ' + max + ' characters.'; },
    readonly: 'The answer is locked.', pasted: function (count) { return count + ' lines pasted.'; },
    wholeAnswer: 'About the whole answer:',
    tagAND: 'and', tagOR: 'or', tagNOT: 'not', tagNAND: 'nand', tagNOR: 'nor', tagXOR: 'xor', tagXNOR: 'xnor', tagIMPLIES: 'implies', tagLET: 'Let',
    tagSAMEROOTS: '(Same roots)', tagANDOR: 'and/or confusion!', tagMISSINGVAR: 'Missing assignments', tagASSUMEPOSVARS: 'Assume +ve vars',
    tagASSUMEPOSREALVARS: 'Assume +ve real vars'
  };
  var TAGS = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'IMPLIES', 'LET', 'SAMEROOTS', 'ANDOR', 'MISSINGVAR', 'ASSUMEPOSVARS', 'ASSUMEPOSREALVARS'];
  function labelSet(given) {
    var out = {}, source = given || {};
    Object.keys(DEFAULTS).forEach(function (key) {
      var value = has(source, key) ? source[key] : DEFAULTS[key];
      out[key] = typeof value === 'function' ? value : (typeof DEFAULTS[key] === 'function' ? DEFAULTS[key] : String(value));
    });
    return out;
  }
  // The markers of STACK's TeX (assessment.mac, stackmaxima.mac) become the page's words. The words are plain text from the catalogue
  // (no backslash, brace or dollar sign is kept), so the TeX stays what the CAS wrote.
  function applyTags(tex, labels) {
    var text = String(tex);
    TAGS.forEach(function (tag) {
      var word = String(labels['tag' + tag] === undefined ? '' : labels['tag' + tag]).replace(/[\\{}$%&#^_~<>]/g, '');
      text = text.split('!' + tag + '!').join(word);
    });
    return text;
  }
  // Text with \(...\) and \[...\] pieces: [{text} | {tex}] (an unclosed piece is text).
  function splitMath(text) {
    var parts = [], pattern = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g, last = 0, match;
    var value = String(text).slice(0, LIMITS.message);
    while ((match = pattern.exec(value))) {
      if (match.index > last) parts.push({ text: value.slice(last, match.index) });
      parts.push({ tex: match[1] !== undefined ? match[1] : match[2] });
      last = pattern.lastIndex;
    }
    if (last < value.length) parts.push({ text: value.slice(last) });
    return parts;
  }

  // ---------------------------------------------------------------- the specification
  function normalizeSpec(spec) {
    if (!spec || typeof spec !== 'object') fail('missing specification');
    var out = { name: typeof spec.name === 'string' && spec.name ? spec.name.slice(0, 200) : 'answer', readonly: spec.readonly === true,
      monospace: spec.monospace === true, align: spec.align === 'right' ? 'right' : 'left', maxLines: LIMITS.lines, lines: [''] };
    if (spec.maxLines !== undefined) {
      if (!Number.isInteger(spec.maxLines) || spec.maxLines < 1 || spec.maxLines > LIMITS.lines) fail('maxLines is a whole number from 1 to ' + LIMITS.lines);
      out.maxLines = spec.maxLines;
    }
    if (spec.description !== undefined) out.description = String(spec.description).slice(0, 2000);
    if (spec.lines !== undefined && spec.lines !== null) out.lines = readLines(spec.lines, out.maxLines);
    return out;
  }
  function readLines(value, max, draft) {
    var list = typeof value === 'string' ? value.split(/\r\n|\r|\n/) : value;
    if (!Array.isArray(list)) fail('the lines are text or a list of text');
    var total = 0, rows = list.map(function (line) {
      if (typeof line !== 'string') fail('a line is not text');
      if (line.length > LIMITS.lineChars) fail('a line is too long');
      total += line.length + 1;
      return line;
    });
    // A draft can fill a 64 KiB saved record before the learner shortens it
    // for checking. Keep the original limit for authored and ordinary writes.
    if (total > (draft ? 64 * 1024 : LIMITS.chars) + 1) fail('the answer is too long');
    if (rows.length > max) fail('too many lines');
    return rows.length ? rows : [''];
  }

  // ---------------------------------------------------------------- the widget
  function create(options) {
    options = options || {};
    var labels = labelSet(options.labels);
    var win = options.window || (typeof window !== 'undefined' ? window : null);
    var doc = options.document || (win && win.document);
    if (!doc) fail('no document');
    var renderTeX = typeof options.renderTeX === 'function' ? options.renderTeX : function (el, tex) { el.textContent = tex; el.classList.add('ctm-equiv-tex-raw'); };
    var onChange = typeof options.onChange === 'function' ? options.onChange : function () {};

    function mount(container, rawSpec) {
      if (container.equivInput) container.equivInput.destroy();
      var spec = normalizeSpec(rawSpec);
      var id = 'ctm-equiv-' + (++counter), destroyed = false, listeners = [], rows = [], seq = 0, readonly = spec.readonly, validated = null, liveTimer = null;
      function alive() { if (destroyed) fail('editor destroyed'); }
      function listen(target, type, handler, capture) { target.addEventListener(type, handler, capture || false); listeners.push(function () { target.removeEventListener(type, handler, capture || false); }); }
      function el(tag, className, attributes) {
        var node = doc.createElement(tag);
        if (className) node.className = className;
        if (attributes) Object.keys(attributes).forEach(function (key) { node.setAttribute(key, attributes[key]); });
        return node;
      }

      container.textContent = '';
      var wrap = el('div', 'ctm-equiv', { role: 'group', 'data-state': 'none' });
      if (spec.monospace) wrap.setAttribute('data-monospace', 'true');
      if (spec.align === 'right') wrap.setAttribute('data-align', 'right');
      wrap.setAttribute('aria-labelledby', id + '-label');
      wrap.setAttribute('aria-describedby', id + '-help' + (spec.description ? ' ' + id + '-desc' : ''));
      var label = el('div', 'ctm-equiv-sr', { id: id + '-label' }); label.textContent = labels.answerLabel(spec.name);
      var help = el('p', 'ctm-equiv-help', { id: id + '-help' }); help.textContent = labels.instructions;
      var describe = null;
      if (spec.description) { describe = el('p', 'ctm-equiv-sr', { id: id + '-desc' }); describe.textContent = spec.description; }
      var list = el('ol', 'ctm-equiv-rows');
      var general = el('div', 'ctm-equiv-general', { id: id + '-general' });
      var toolbar = el('div', 'ctm-equiv-toolbar');
      var add = el('button', 'ctm-equiv-button ctm-equiv-add', { type: 'button' }); add.textContent = labels.addLine;
      toolbar.appendChild(add);
      var live = el('div', 'ctm-equiv-sr ctm-equiv-live', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
      wrap.appendChild(label); wrap.appendChild(help); if (describe) wrap.appendChild(describe);
      wrap.appendChild(list); wrap.appendChild(general); wrap.appendChild(toolbar); wrap.appendChild(live);
      container.appendChild(wrap);

      function announce(text) {
        // A polite region says a change once: an empty region first, then the text, so that the same text twice is read twice.
        live.textContent = '';
        if (liveTimer !== null) win.clearTimeout(liveTimer);
        liveTimer = win.setTimeout(function () { liveTimer = null; if (!destroyed) live.textContent = text; }, 30);
      }

      // --- rows
      function makeRow(text) {
        var row = { n: 0, li: el('li', 'ctm-equiv-row', { 'data-state': 'none' }) };
        var line = el('div', 'ctm-equiv-line');
        row.num = el('span', 'ctm-equiv-num', { 'aria-hidden': 'true' });
        row.input = el('input', 'ctm-equiv-input', { type: 'text', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false',
          enterkeyhint: 'next', maxlength: String(LIMITS.lineChars), 'data-gramm': 'false' });
        row.input.value = text;
        row.copy = el('button', 'ctm-equiv-button ctm-equiv-copy', { type: 'button' });
        row.copyText = el('span', 'ctm-equiv-button-text', { 'aria-hidden': 'true' }); row.copyText.textContent = labels.copyShort; row.copy.appendChild(row.copyText);
        row.remove = el('button', 'ctm-equiv-button ctm-equiv-remove', { type: 'button' });
        row.removeText = el('span', 'ctm-equiv-button-text', { 'aria-hidden': 'true' }); row.removeText.textContent = labels.removeShort; row.remove.appendChild(row.removeText);
        row.check = el('div', 'ctm-equiv-check', { id: id + '-check-' + (++counter) });
        row.mark = el('span', 'ctm-equiv-mark', { 'aria-hidden': 'true' });
        row.stateText = el('span', 'ctm-equiv-sr');
        row.body = el('span', 'ctm-equiv-body');
        row.check.appendChild(row.mark); row.check.appendChild(row.stateText); row.check.appendChild(row.body);
        line.appendChild(row.num); line.appendChild(row.input); line.appendChild(row.copy); line.appendChild(row.remove);
        row.li.appendChild(line); row.li.appendChild(row.check);
        row.input.setAttribute('aria-describedby', row.check.id);
        wireRow(row);
        return row;
      }
      function indexOf(row) { return rows.indexOf(row); }
      function renumber() {
        rows.forEach(function (row, index) {
          row.n = index + 1;
          row.num.textContent = String(row.n);
          row.input.setAttribute('aria-label', labels.lineLabel(row.n, rows.length));
          row.copy.setAttribute('aria-label', labels.copyLine(row.n));
          row.remove.setAttribute('aria-label', labels.removeLine(row.n));
          row.remove.disabled = readonly || rows.length === 1;
          row.copy.disabled = readonly || rows.length >= spec.maxLines;
        });
        add.disabled = readonly || rows.length >= spec.maxLines;
      }
      function values() { return rows.map(function (row) { return row.input.value; }); }
      function nonEmpty() { return values().map(function (v) { return v.trim(); }).filter(function (v) { return v !== ''; }); }
      function read() {
        alive();
        var lines = nonEmpty();
        return { text: lines.join('\n'), lines: lines, rows: values() };
      }
      function markStale() {
        wrap.setAttribute('data-state', 'checking'); wrap.setAttribute('aria-busy', 'true');
        rows.forEach(function (row) { if (row.li.getAttribute('data-state') !== 'none') row.li.setAttribute('data-stale', 'true'); });
        general.setAttribute('data-stale', 'true');
      }
      function changed(kind, extra) {
        seq++;
        markStale();
        var data = read();
        var event = { kind: kind, seq: seq, text: data.text, lines: data.lines, rows: data.rows };
        if (extra) Object.keys(extra).forEach(function (key) { event[key] = extra[key]; });
        onChange(event);
      }
      function insertRow(at, text, kind, from) {
        if (rows.length >= spec.maxLines) { announce(labels.tooManyLines(spec.maxLines)); return null; }
        var row = makeRow(text);
        rows.splice(at, 0, row);
        var after = rows[at + 1];
        list.insertBefore(row.li, after ? after.li : null);
        renumber();
        announce(kind === 'copy' ? labels.copied(at + 1, from) : labels.added(at + 1));
        return row;
      }
      function removeRow(row) {
        var at = indexOf(row);
        if (rows.length === 1) { announce(labels.lastLine); return; }
        rows.splice(at, 1);
        list.removeChild(row.li);
        renumber();
        announce(labels.removed(at + 1));
        var next = rows[Math.min(at, rows.length - 1)];
        // keep the focus where the learner is: the line before the removed one (or the line that took its place)
        var target = rows[Math.max(0, at - 1)] || next;
        target.input.focus();
        changed('remove', { row: at + 1 });
      }
      function wireRow(row) {
        listen(row.input, 'input', function () { if (!readonly) changed('edit', { row: indexOf(row) + 1 }); });
        listen(row.input, 'keydown', function (event) {
          if (event.isComposing || event.keyCode === 229 || readonly) return;
          var at = indexOf(row);
          if (event.key === 'Enter') {
            event.preventDefault();
            var copy = event.shiftKey;
            var fresh = insertRow(at + 1, copy ? row.input.value : '', copy ? 'copy' : 'add', at + 1);
            if (fresh) { fresh.input.focus(); if (copy) fresh.input.select(); changed(copy ? 'copy' : 'add', { row: at + 2 }); }
          } else if (event.key === 'Backspace' && row.input.value === '' && rows.length > 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            removeRow(row);
          } else if (event.key === 'ArrowUp' && at > 0 && !event.shiftKey && !event.altKey) {
            event.preventDefault(); rows[at - 1].input.focus();
          } else if (event.key === 'ArrowDown' && at < rows.length - 1 && !event.shiftKey && !event.altKey) {
            event.preventDefault(); rows[at + 1].input.focus();
          }
        });
        // Several lines pasted in one go become lines (a text box of one line would join them with spaces).
        listen(row.input, 'paste', function (event) {
          if (readonly) return;
          var data = event.clipboardData && event.clipboardData.getData ? event.clipboardData.getData('text') : '';
          if (!/[\r\n]/.test(data)) return;
          event.preventDefault();
          var pieces = data.split(/\r\n|\r|\n/).map(function (p) { return p.replace(/\s+$/, ''); });
          while (pieces.length && pieces[pieces.length - 1] === '') pieces.pop();
          if (!pieces.length) return;
          var at = indexOf(row), input = row.input;
          var head = input.value.slice(0, input.selectionStart || 0), tail = input.value.slice(input.selectionEnd || 0);
          if (rows.length - 1 + pieces.length > spec.maxLines) { announce(labels.tooManyLines(spec.maxLines)); return; }
          // Include the text outside the selection before checking the size.
          // A programmatic value can exceed the box's maxlength.
          pieces[0] = head + pieces[0];
          pieces[pieces.length - 1] += tail;
          if (pieces.some(function (p) { return p.length > LIMITS.lineChars; })) {
            announce(labels.pasteTooLong(LIMITS.lineChars)); return;
          }
          input.value = pieces[0];
          for (var i = 1; i < pieces.length; i++) insertRow(at + i, pieces[i], 'add', 0);
          announce(labels.pasted(pieces.length));
          rows[at + pieces.length - 1].input.focus();
          changed('paste', { row: at + 1 });
        });
        listen(row.copy, 'click', function () {
          if (readonly) return;
          var at = indexOf(row), fresh = insertRow(at + 1, row.input.value, 'copy', at + 1);
          if (fresh) { fresh.input.focus(); fresh.input.select(); changed('copy', { row: at + 2 }); }
        });
        listen(row.remove, 'click', function () { if (!readonly) removeRow(row); });
      }
      listen(add, 'click', function () {
        if (readonly) return;
        var fresh = insertRow(rows.length, '', 'add', 0);
        if (fresh) { fresh.input.focus(); changed('add', { row: rows.length }); }
      });

      // --- validation
      function fillMath(target, text, keep) {
        // textContent for the text, the host's renderTeX for the TeX, never markup
        target.textContent = '';
        splitMath(text).forEach(function (part) {
          var span = el('span', part.tex !== undefined ? 'ctm-equiv-math' : 'ctm-equiv-text');
          if (part.tex !== undefined) renderTeX(span, applyTags(part.tex.slice(0, LIMITS.tex), labels), { display: false });
          else span.textContent = applyTags(part.text, labels);
          target.appendChild(span);
        });
      }
      // A message that echoes the learner's text (the admission's refusals) is shown as plain text, TeX delimiters and all: the learner's own
      // `\(...\)` must not be typeset as if the page had written it. The host says so with `plain` (a line) or `plainMessages` (the whole answer).
      function fillPlainOrMath(target, text, plain) {
        if (!plain) { fillMath(target, text); return; }
        target.textContent = '';
        var span = el('span', 'ctm-equiv-text'); span.textContent = applyTags(String(text).slice(0, LIMITS.message), labels); target.appendChild(span);
      }
      function renderRowCheck(row, result) {
        var body = row.body;
        body.textContent = '';
        var state = result && (result.state === 'valid' || result.state === 'invalid' || result.state === 'comment') ? result.state : 'none';
        row.li.setAttribute('data-state', state);
        row.li.removeAttribute('data-stale');
        // A line whose step is marked wrong (the red arrow of STACK's argument) is a valid expression, but not a valid step: no tick beside the arrow.
        var stepWrong = state === 'valid' && result && typeof result.symbol === 'string' && /\\color\{red\}/.test(result.symbol);
        if (stepWrong) row.li.setAttribute('data-step', 'wrong'); else row.li.removeAttribute('data-step');
        row.mark.textContent = stepWrong ? '' : state === 'valid' ? '✓' : state === 'invalid' ? '✗' : state === 'comment' ? '“' : '';
        row.stateText.textContent = stepWrong ? labels.stateStepWrong + '. ' : state === 'valid' ? labels.stateValid + '. ' : state === 'invalid' ? labels.stateInvalid + '. ' : state === 'comment' ? labels.stateComment + '. ' : '';
        if (!result || state === 'none') return;
        var tex = el('span', 'ctm-equiv-display');
        if (typeof result.symbol === 'string' && result.symbol) { var s = el('span', 'ctm-equiv-symbol'); renderTeX(s, applyTags(result.symbol.slice(0, LIMITS.tex), labels), { display: false }); tex.appendChild(s); }
        if (typeof result.tex === 'string' && result.tex) { var t = el('span', 'ctm-equiv-expression'); renderTeX(t, applyTags(result.tex.slice(0, LIMITS.tex), labels), { display: false }); tex.appendChild(t); }
        if (typeof result.domain === 'string' && result.domain) { var d = el('span', 'ctm-equiv-domain'); renderTeX(d, applyTags(result.domain.slice(0, LIMITS.tex), labels), { display: false }); tex.appendChild(d); }
        if (tex.firstChild) body.appendChild(tex);
        if (typeof result.message === 'string' && result.message) { var m = el('span', 'ctm-equiv-message'); fillPlainOrMath(m, result.message, result.plain === true); body.appendChild(m); }
      }
      function keepHeight(node) {
        // The check of a line never gets shorter while the learner types: a result that is shorter than the one before leaves the room, so that
        // the lines below do not move.
        var box = node.getBoundingClientRect ? node.getBoundingClientRect() : null, height = box && box.height ? box.height : (node.offsetHeight || 0), floor = Number(node.getAttribute('data-floor') || 0);
        if (height > floor) { node.setAttribute('data-floor', String(height)); node.style.minHeight = height + 'px'; }
      }
      function setValidation(result) {
        alive();
        if (!result || typeof result !== 'object') fail('the validation is an object');
        if (result.seq !== undefined && result.seq !== null && result.seq !== seq) return false; // an answer to a text that has changed since
        var state = ['valid', 'invalid', 'blank', 'error'].indexOf(result.state) >= 0 ? result.state : 'error';
        validated = result;
        var lines = Array.isArray(result.lines) ? result.lines : [], k = 0, firstBad = null;
        rows.forEach(function (row) {
          if (row.input.value.trim() === '') { renderRowCheck(row, null); return; }
          var item = lines[k++];
          renderRowCheck(row, item && typeof item === 'object' ? item : null);
          if (item && item.state === 'invalid' && !firstBad) firstBad = { n: row.n, message: item.message };
          keepHeight(row.check);
        });
        general.textContent = '';
        general.removeAttribute('data-stale');
        var messages = Array.isArray(result.messages) ? result.messages.filter(function (m) { return typeof m === 'string' && m; }) : [];
        if (messages.length) { var prefix = el('span', 'ctm-equiv-sr'); prefix.textContent = labels.wholeAnswer + ' '; general.appendChild(prefix); }
        messages.slice(0, 5).forEach(function (message) {
          var p = el('p', 'ctm-equiv-message ctm-equiv-general-message'); fillPlainOrMath(p, message, result.plainMessages === true); general.appendChild(p);
        });
        keepHeight(general);
        wrap.setAttribute('data-state', state); wrap.removeAttribute('aria-busy');
        var spoken;
        if (state === 'blank') spoken = labels.blank;
        else if (state === 'error') spoken = labels.answerError;
        else if (state === 'valid') spoken = labels.allValid(nonEmpty().length);
        else if (firstBad) spoken = firstBad.message ? labels.someInvalid(firstBad.n, String(firstBad.message).replace(/\\[()[\]]/g, '').slice(0, 300)) : labels.someInvalidPlain(firstBad.n);
        else spoken = messages.length ? messages.join(' ').replace(/\\[()[\]]/g, '').slice(0, 300) : labels.answerInvalid;
        announce(spoken);
        return true;
      }
      function write(value, settings) {
        alive();
        var lines = readLines(value, spec.maxLines, settings && settings.silent === true);
        rows.forEach(function (row) { list.removeChild(row.li); });
        rows = [];
        lines.forEach(function (text) { var row = makeRow(text); rows.push(row); list.appendChild(row.li); });
        renumber();
        // Restoring a draft replaces any old validation without requesting
        // another check, announcing an edit or leaving the editor busy.
        if (settings && settings.silent) {
          seq++;
          validated = null;
          general.textContent = ''; general.removeAttribute('data-stale');
          wrap.setAttribute('data-state', 'none'); wrap.removeAttribute('aria-busy');
          if (liveTimer !== null) { win.clearTimeout(liveTimer); liveTimer = null; }
          live.textContent = '';
          return;
        }
        changed('write');
      }
      function setReadonly(flag) {
        alive();
        readonly = flag === true;
        rows.forEach(function (row) { row.input.readOnly = readonly; if (readonly) row.input.setAttribute('aria-readonly', 'true'); else row.input.removeAttribute('aria-readonly'); });
        wrap.setAttribute('data-readonly', readonly ? 'true' : 'false');
        renumber();
        if (readonly) announce(labels.readonly);
      }

      // --- start
      spec.lines.forEach(function (text) { var row = makeRow(text); rows.push(row); list.appendChild(row.li); });
      renumber();
      if (readonly) setReadonly(true);
      var api = { read: read, write: write, setValidation: setValidation, setReadonly: setReadonly, element: wrap, name: spec.name,
        get seq() { return seq; },
        focus: function () { alive(); var target = rows.find(function (row) { return row.input.value === ''; }) || rows[rows.length - 1]; target.input.focus(); },
        destroy: function () {
          if (destroyed) return; destroyed = true;
          if (liveTimer !== null) win.clearTimeout(liveTimer);
          listeners.forEach(function (remove) { remove(); });
          container.textContent = ''; delete container.equivInput;
        } };
      container.equivInput = api;
      return api;
    }
    return { mount: mount, render: mount };
  }

  root.EquivInput = { version: VERSION, create: create, normalizeSpec: normalizeSpec, applyTags: applyTags, splitMath: splitMath, limits: LIMITS, labelSet: labelSet };
  if (typeof module === 'object' && module && module.exports) module.exports = root.EquivInput;
})(typeof window !== 'undefined' ? window : globalThis);
