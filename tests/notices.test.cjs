// NOTICE and the origin statement (no behaviour): the upstream licence of coatless-quarto/pyodide as it is since
// upstream commit 9217dc9, its copyright notice, the files with upstream names, and the third-party files of the
// shipped ctm-libs copy with their licence texts. All of it is INSIDE the extension folders: `quarto add` copies only those.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const squash = text => text.replace(/\s+/g, ' ');
const OWN = '_extensions/pyodide-interaktiv/';

test('the origin statement gives the upstream licence and copyright, and no longer says there is none', () => {
  const text = squash(read('docs/acknowledgements.md'));
  assert.ok(!/currently has no LICENSE/i.test(text) && !/nor has it ever had one/.test(text));
  assert.ok(text.includes('9217dc9'));
  assert.ok(text.includes('AGPL-3.0-or-later with the Quarto Rendered Output Exception'));
  assert.ok(text.includes('Copyright (C) 2023-2026 James J Balamuta'));
  assert.ok(text.includes('Copyright (c) 2021 Guido Zuidhof'));
});

test('NOTICE carries the upstream notice and names every file that has an upstream name', () => {
  const notice = squash(read(OWN + 'NOTICE'));
  assert.ok(notice.includes('Copyright (C) 2023-2026 James J Balamuta'));
  assert.ok(notice.includes('9217dc9b376da1ec093d50d6091ba8d4772820a4'));
  for (const name of ['qpyodide.lua', 'qpyodide-cell-classes.js', 'qpyodide-cell-initialization.js',
    'qpyodide-document-engine-initialization.js', 'qpyodide-document-settings.js', 'qpyodide-document-status.js',
    'qpyodide-monaco-editor-init.html', 'qpyodide-styling.css', '_extension.yml']) {
    assert.ok(fs.existsSync(path.join(ROOT, '_extensions/pyodide-interaktiv', name)), name);
    assert.ok(notice.includes('_extensions/pyodide/' + name), name + ' is not in NOTICE');
  }
});

test('the third-party files of the shipped ctm-libs copy come with their NOTICE and licence texts, inside the extension folders', () => {
  const libs = '_extensions/ctm-libs/';
  assert.ok(fs.existsSync(path.join(ROOT, libs + 'runtime/coi-serviceworker.js')));
  const notice = squash(read(libs + 'NOTICE'));
  const texts = {
    [libs + 'LICENSES/coi-serviceworker-MIT.txt']: ['Copyright (c) 2021 Guido Zuidhof', 'Permission is hereby granted'],
    [OWN + 'LICENSES/coatless-quarto-pyodide-LICENSE-EXCEPTION.md']: ['Copyright (C) 2023-2026 James J Balamuta', 'Quarto Rendered Output Exception'],
    [libs + 'LICENSES/opentelemetry-api-Apache-2.0.txt']: ['Apache License', 'Version 2.0, January 2004'],
    [libs + 'LICENSES/standardwebhooks-MIT.txt']: ['Copyright (c) 2023 Standard Webhooks'],
    [libs + 'LICENSES/stablelib-base64-MIT.txt']: ['Copyright (C) 2016 Dmitry Chestnykh'],
    [libs + 'LICENSES/fast-sha256-Unlicense.txt']: ['free and unencumbered software'],
    [libs + 'LICENSES/anthropic-sdk-qs-BSD-3-Clause.txt']: ['Copyright (c) 2014, Nathan LaFreniere and other', 'Redistributions in binary form must reproduce'],
    [libs + 'LICENSES/anthropic-sdk-partial-json-parser-MIT.txt']: ['Copyright (c) 2017 indgov', 'Permission is hereby granted'],
    [libs + 'LICENSES/anthropic-sdk-host-environment-MIT.txt']: ['Copyright (c) 2015 James Messinger', 'Permission is hereby granted'],
    [libs + 'LICENSES/anthropic-sdk-MIT.txt']: ['MIT License below still applies', 'Permission is hereby granted'],
    [libs + 'ui/vendor/sortable.LICENSE']: ['Copyright (c) 2019 All contributors to Sortable'],
    [libs + 'feedback/anthropic-sdk.LICENSE']: ['Copyright 2023 Anthropic, PBC.']
  };
  for (const [file, needles] of Object.entries(texts)) {
    for (const needle of needles) assert.ok(read(file).includes(needle), file + ': ' + needle);
    if (file.startsWith(libs)) assert.ok(notice.includes(file.slice(libs.length)) || file.endsWith('.LICENSE'), file + ' is not named in the ctm-libs NOTICE');
  }
});

test('the AGPL text, the NOTICE and the upstream exception are inside _extensions/pyodide-interaktiv/, and no licence folder lies outside', () => {
  assert.equal(read(OWN + 'LICENSE'), read('LICENSE'));
  assert.equal(read('_extensions/ctm-libs/LICENSE'), read('LICENSE'), 'the shipped ctm-libs carries the same AGPL text');
  assert.ok(!fs.existsSync(path.join(ROOT, 'LICENSES')), 'LICENSES/ must live in the extension folder');
  const root = squash(read('NOTICE'));
  assert.ok(root.includes('_extensions/pyodide-interaktiv/NOTICE') && root.includes('_extensions/ctm-libs/NOTICE'));
});

test('both NOTICEs describe the vendored Sortable.js in the same way: unchanged inside a wrapper, not unmodified', () => {
  const wrapper = 'unchanged inside a wrapper that';
  const entry = notice => (notice.match(/Sortable\.js 1\.15\.6[^)]*\)|ui\/vendor\/sortable\.min\.js .*?Licence:/) || [''])[0];
  const libs = entry(squash(read('_extensions/ctm-libs/NOTICE')));
  const own = entry(squash(read(OWN + 'NOTICE')));
  assert.ok(libs.includes(wrapper) && libs.includes('scripts/vendor-sortable.cjs'), 'ctm-libs NOTICE: ' + libs);
  assert.ok(own.includes(wrapper) && own.includes('scripts/vendor-sortable.cjs'), OWN + 'NOTICE: ' + own);
  for (const text of [libs, own]) assert.ok(!/unmodified/i.test(text), text);
  assert.ok(read('_extensions/ctm-libs/ui/vendor/sortable.min.js').includes('/*! Sortable 1.15.6 - MIT'), 'the upstream banner is kept');
});
