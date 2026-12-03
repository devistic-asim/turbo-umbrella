import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { STRINGS } from '../js/i18n.js';

const root = path.resolve(import.meta.dirname, '..');

function sourceFiles() {
  const files = ['index.html', 'sw.js', 'css/app.css'];
  for (const name of readdirSync(path.join(root, 'js'))) {
    if (name.endsWith('.js')) files.push(path.join('js', name));
  }
  return files;
}

test('the page does not load third-party code', () => {
  const allowed = new Set(['https://api.github.com']);
  for (const file of sourceFiles()) {
    const text = readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(text, /innerHTML|eval\(|new Function/);
    for (const match of text.matchAll(/https?:\/\/[^\s"'`)]+/g)) {
      const url = match[0].replace(/[.,;]+$/, '');
      assert.ok(allowed.has(url), `${file} references ${url}`);
    }
  }
});

test('both languages have the same strings', () => {
  const english = Object.keys(STRINGS.en).sort();
  const roman = Object.keys(STRINGS.ur).sort();
  assert.deepEqual(roman, english);
  for (const key of english) {
    assert.ok(STRINGS.en[key].length > 0);
    assert.ok(STRINGS.ur[key].length > 0);
  }
});

test('icons are real PNG files', () => {
  for (const name of ['icons/favicon.png', 'icons/icon-192.png', 'icons/icon-512.png']) {
    const bytes = readFileSync(path.join(root, name));
    assert.equal(bytes[0], 137);
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
  }
});
