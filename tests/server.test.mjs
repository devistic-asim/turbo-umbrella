import assert from 'node:assert/strict';
import test from 'node:test';
import { HOST, createServer, fileForRequest } from '../server/local-server.mjs';

test('the server is locked to loopback and refuses paths outside the folder', async () => {
  assert.equal(HOST, '127.0.0.1');
  assert.equal(fileForRequest('/'), fileForRequest('/index.html'));
  assert.equal(fileForRequest('/../etc/passwd'), null);
  assert.equal(fileForRequest('/%2e%2e/%2e%2e/etc/passwd'), null);
  assert.equal(fileForRequest('/..\\..\\etc\\passwd'), null);

  const server = createServer();
  await new Promise((resolve) => server.listen(0, HOST, resolve));
  const address = server.address();
  assert.equal(address.address, '127.0.0.1');
  try {
    const home = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    const html = await home.text();
    assert.match(html, /Pet Pics/);
    const script = await fetch(`http://127.0.0.1:${address.port}/assets/potd.js`);
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /javascript/);
    const escaped = await fetch(`http://127.0.0.1:${address.port}/%2e%2e/%2e%2e/etc/passwd`);
    assert.notEqual(escaped.status, 200);
    const body = await escaped.text();
    assert.doesNotMatch(body, /root:x:/);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});
