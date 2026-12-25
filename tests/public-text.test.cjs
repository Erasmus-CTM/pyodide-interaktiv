// The repository's text speaks to teachers and maintainers about what the extension does, not about how a change
// was tracked. This test fails on the name of the review and on finding numbers in the tracked files (the forms are
// listed at PATTERNS); shorter design labels, such as a letter followed by one or two digits, are not checked here. The copy of
// ctm-libs that scripts/sync-ctm-libs.py writes is ctm-libs' own text and is checked there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const repo = path.resolve(__dirname, '..');
const listed = spawnSync('git', ['ls-files', '-z'], {cwd: repo, encoding: 'utf8'});
const skip = listed.status === 0 ? false : 'a git checkout is required';
// Written by scripts/sync-ctm-libs.py, byte for byte from ctm-libs.
const GENERATED = ['_extensions/ctm-libs/', '_extensions/ai-feedback/', '_extensions/pyodide-interaktiv/ctm-bootstrap.lua'];
// Built from parts, so that this file does not match itself: the name of the review, a finding number in
// parentheses (F, N or P and two digits), F and a hyphen before a number, and P before two digits. P and two
// digits next to + / or = is base64 (an integrity hash in package-lock.json, a data: URI), not a finding number.
const PATTERNS = [
  new RegExp('\\b' + 'aud' + 'it\\b', 'i'),
  new RegExp('\\(' + '[FNP]' + '\\d{2}\\)'),
  new RegExp('\\b' + 'F-' + '\\d{2,3}\\b'),
  new RegExp('(?<![\\w+/])' + 'P' + '\\d{2}(?![\\w+/=])'),
];
const labelled = line => PATTERNS.some(pattern => pattern.test(line));

test('the check finds finding numbers in prose and leaves encoded data alone', () => {
  for (const line of ['Fixed in (' + 'F13).', 'See F-' + '79 for this.', 'the P' + '22 change', 'P' + '22: a label']) {
    assert.ok(labelled(line), line);
  }
  for (const line of [
    '"integrity": "sha512-Ab/P' + '12+cd=="',
    'url(data:image/png;base64,iVBOR+P' + '12/xyz)',
    'ends in /P' + '12',
    'MP' + '3 and P' + '123 are not finding numbers',
  ]) {
    assert.ok(!labelled(line), line);
  }
});

test('tracked text carries no review name or finding numbers', {skip}, () => {
  const found = [];
  for (const file of listed.stdout.split('\0').filter(Boolean)) {
    if (GENERATED.some(prefix => file === prefix || file.startsWith(prefix))) continue;
    if (!fs.existsSync(path.join(repo, file))) continue; // deleted, not yet committed
    const bytes = fs.readFileSync(path.join(repo, file));
    if (bytes.includes(0)) continue; // binary
    bytes.toString('utf8').split('\n').forEach((line, index) => {
      if (labelled(line)) found.push(`${file}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(found, [], 'describe the behaviour instead:\n' + found.join('\n'));
});
