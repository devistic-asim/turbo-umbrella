import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function localImports(rel) {
  const text = read(rel);
  return [...text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((match) => {
    const resolved = path.normalize(path.join(path.dirname(rel), match[1]));
    return resolved.split(path.sep).join('/');
  });
}

test('the service worker caches every module the page imports', () => {
  const sw = read('sw.js');
  const seen = new Set();
  const queue = ['assets/app.js'];
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    for (const child of localImports(rel)) queue.push(child);
  }
  for (const rel of seen) {
    assert.match(sw, new RegExp(`\\./${rel.replaceAll('/', '\\/')}`));
  }
  for (const file of ['index.html', 'assets/styles.css', 'manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png']) {
    assert.match(sw, new RegExp(file.replaceAll('.', '\\.')));
  }
});

test('the page does not embed third-party scripts or HTML injection', () => {
  const html = read('index.html');
  const app = read('assets/app.js');
  assert.equal(html.includes('innerHTML'), false);
  assert.equal(app.includes('innerHTML'), false);
  assert.equal(app.includes('eval('), false);
  assert.equal(html.includes('google-analytics'), false);
  assert.equal(html.includes('googletagmanager'), false);
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(scripts, ['./assets/app.js']);
});

test('Devistic colours are the theme tokens', () => {
  const css = read('assets/styles.css');
  for (const token of ['#1E293B', '#637285', '#F5F9FC', '#20B683', '#3BC1E6', '#FFEB5B']) {
    assert.match(css, new RegExp(token, 'i'));
  }
});
