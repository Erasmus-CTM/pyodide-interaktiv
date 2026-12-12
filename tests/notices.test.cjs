// NOTICE and the origin statement (no behaviour): the upstream licence of coatless-quarto/pyodide as it is since
// upstream commit 9217dc9, its copyright notice, the files with upstream names, and the third-party files of the
// shipped ctm-libs copy with their licence texts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const squash = text => text.replace(/\s+/g, ' ');

test('the origin statement gives the upstream licence and copyright, and no longer says there is none', () => {
  const text = squash(read('docs/acknowledgements.md'));
  assert.ok(!/currently has no LICENSE/i.test(text) && !/nor has it ever had one/.test(text));
  assert.ok(text.includes('9217dc9'));
  assert.ok(text.includes('AGPL-3.0-or-later with the Quarto Rendered Output Exception'));
  assert.ok(text.includes('Copyright (C) 2023-2026 James J Balamuta'));
  assert.ok(text.includes('Copyright (c) 2021 Guido Zuidhof'));
});

test('NOTICE carries the upstream notice and names every file that has an upstream name', () => {
  const notice = squash(read('NOTICE'));
  assert.ok(notice.includes('Copyright (C) 2023-2026 James J Balamuta'));
  assert.ok(notice.includes('9217dc9b376da1ec093d50d6091ba8d4772820a4'));
  for (const name of ['qpyodide.lua', 'qpyodide-cell-classes.js', 'qpyodide-cell-initialization.js',
    'qpyodide-document-engine-initialization.js', 'qpyodide-document-settings.js', 'qpyodide-document-status.js',
    'qpyodide-monaco-editor-init.html', 'qpyodide-styling.css', '_extension.yml']) {
    assert.ok(fs.existsSync(path.join(ROOT, '_extensions/pyodide-interaktiv', name)), name);
    assert.ok(notice.includes('_extensions/pyodide/' + name), name + ' is not in NOTICE');
  }
});

test('the third-party files of the shipped ctm-libs copy are in NOTICE and their licence texts are shipped', () => {
  const notice = squash(read('NOTICE'));
  assert.ok(fs.existsSync(path.join(ROOT, '_extensions/ctm-libs/runtime/coi-serviceworker.js')));
  const texts = {
    'LICENSES/coi-serviceworker-MIT.txt': ['Copyright (c) 2021 Guido Zuidhof', 'Permission is hereby granted'],
    'LICENSES/coatless-quarto-pyodide-LICENSE-EXCEPTION.md': ['Copyright (C) 2023-2026 James J Balamuta', 'Quarto Rendered Output Exception'],
    'LICENSES/opentelemetry-api-Apache-2.0.txt': ['Apache License', 'Version 2.0, January 2004'],
    'LICENSES/standardwebhooks-MIT.txt': ['Copyright (c) 2023 Standard Webhooks'],
    'LICENSES/stablelib-base64-MIT.txt': ['Copyright (C) 2016 Dmitry Chestnykh'],
    'LICENSES/fast-sha256-Unlicense.txt': ['free and unencumbered software'],
    '_extensions/ctm-libs/feedback/anthropic-sdk.LICENSE': ['Copyright 2023 Anthropic, PBC.']
  };
  for (const [file, needles] of Object.entries(texts)) {
    for (const needle of needles) assert.ok(read(file).includes(needle), file + ': ' + needle);
    assert.ok(notice.includes(file), file + ' is not named in NOTICE');
  }
});
