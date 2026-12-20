// The repository's text speaks to teachers and maintainers about what the extension does, not about how a change
// was tracked: no internal labels, such as a finding number in parentheses, in the tracked files. The copy of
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
// parentheses (F, N or P and two digits), F and a hyphen before a number, and P before two digits.
const PATTERNS = [
  new RegExp('\\b' + 'aud' + 'it\\b', 'i'),
  new RegExp('\\(' + '[FNP]' + '\\d{2}\\)'),
  new RegExp('\\b' + 'F-' + '\\d{2,3}\\b'),
  new RegExp('\\b' + 'P' + '\\d{2}\\b'),
];

test('tracked text carries no internal tracking labels', {skip}, () => {
  const found = [];
  for (const file of listed.stdout.split('\0').filter(Boolean)) {
    if (GENERATED.some(prefix => file === prefix || file.startsWith(prefix))) continue;
    if (!fs.existsSync(path.join(repo, file))) continue; // deleted, not yet committed
    const bytes = fs.readFileSync(path.join(repo, file));
    if (bytes.includes(0)) continue; // binary
    bytes.toString('utf8').split('\n').forEach((line, index) => {
      if (PATTERNS.some(pattern => pattern.test(line))) found.push(`${file}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(found, [], 'describe the behaviour instead:\n' + found.join('\n'));
});
