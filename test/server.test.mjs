import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { resolveSafe, startServer } from '../server/local-server.mjs';

test('paths stay inside the app folder', () => {
  const root = '/tmp/pictures-root';
  assert.equal(resolveSafe(root, '/'), `${root}/index.html`);
  assert.equal(resolveSafe(root, '/index.html'), `${root}/index.html`);
  assert.equal(resolveSafe(root, '/js/app.js'), `${root}/js/app.js`);
  assert.equal(resolveSafe(root, '/../etc/passwd'), null);
  assert.equal(resolveSafe(root, '/%2e%2e/etc/passwd'), null);
  assert.equal(resolveSafe(root, '/.git/config'), null);
  assert.equal(resolveSafe(root, '/icons/.secret'), null);
});

test('server refuses a non-loopback host', () => {
  const result = spawnSync(process.execPath, ['server/local-server.mjs'], {
    env: { ...process.env, HOST: '0.0.0.0', PORT: '8798' },
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /127\.0\.0\.1/);
});

test('server answers on 127.0.0.1 and hides dot files', async () => {
  const server = await startServer({ port: 8797 });
  try {
    assert.equal(server.address().address, '127.0.0.1');
    const page = await fetch('http://127.0.0.1:8797/');
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(html, /Pictures/);
    const hidden = await fetch('http://127.0.0.1:8797/.git/config');
    assert.equal(hidden.status, 404);
    const method = await fetch('http://127.0.0.1:8797/', { method: 'POST' });
    assert.equal(method.status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
