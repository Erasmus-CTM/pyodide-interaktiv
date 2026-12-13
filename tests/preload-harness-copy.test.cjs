// tests/browser/preload-harness.mjs is one file in three repositories (the canonical copy is in
// Erasmus-CTM/pyodide-interaktiv; py-exercise and math-exercise carry byte-identical copies).
// A change to one copy that is not made to the others fails here. When the harness changes:
// edit pyodide-interaktiv's copy, copy it to the other two, and put the new hash in all three tests.
const test = require('node:test'), assert = require('node:assert/strict');
const crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path');

const SHA256 = '9f1683226e49f9fc3e13ba4fe79f162683fedbf3cdf6da148e160c78c87709d7';

test('the browser tests\' preload harness is the shared copy (same bytes in pyodide-interaktiv, py-exercise and math-exercise)', () => {
  const bytes = fs.readFileSync(path.join(__dirname, 'browser', 'preload-harness.mjs'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), SHA256,
    'the harness differs from the shared copy: change it in pyodide-interaktiv first, copy it to py-exercise and math-exercise, and update the hash in all three tests/preload-harness-copy tests');
});
