// Owner UI rules on the storefront: popover selects (no native <select> or date/time inputs),
// a 12px type floor in the theme, and no grey pills on the date tile or the week strip.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out); else if (/\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('storefront uses popover selects, never native selects or date/time inputs', () => {
  const offenders = walk(path.join(root, 'features/storefront')).filter((file) => /<select[\s>]|type=["'](date|time|datetime-local)["']/.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(offenders.map((file) => path.relative(root, file)), []);
  const select = fs.readFileSync(path.join(root, 'features/storefront/components/SfSelect.tsx'), 'utf8');
  assert.match(select, /@radix-ui\/react-select/);
  assert.match(select, /<input type="hidden" name=\{name\}/, 'server-action forms still receive the value');
});

test('rigel theme keeps a 12px floor', () => {
  const css = fs.readFileSync(path.join(root, 'features/storefront/styles/rigel.css'), 'utf8');
  const small = [...css.matchAll(/font-size:\s*(0?\.\d+)rem/g)].map((m) => Number(m[1])).filter((rem) => rem < 0.75);
  assert.deepEqual(small, []);
  assert.doesNotMatch(css, /font-size:\s*(9|10|11)px/);
});

test('date tile and week strip are dot plus text, not grey pills', () => {
  const css = fs.readFileSync(path.join(root, 'features/storefront/styles/rigel.css'), 'utf8');
  const block = (selector) => css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)));
  assert.doesNotMatch(block('.storefront .sf-tile-pill'), /background/);
  assert.match(css, /\.storefront \.sf-tile-pill::before \{[^}]*border-radius: 50%/);
  assert.doesNotMatch(block('.storefront .sf-week span[data-on="true"]'), /background/);
});
