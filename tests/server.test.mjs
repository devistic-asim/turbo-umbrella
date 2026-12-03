import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveStaticPath } from '../server/local-server.mjs';

const root = '/tmp/contacts-root';

test('static paths stay inside the app root', () => {
  assert.equal(resolveStaticPath(root, '/'), `${root}/index.html`);
  assert.equal(resolveStaticPath(root, '/assets/app.js'), `${root}/assets/app.js`);
  assert.equal(resolveStaticPath(root, '/../etc/passwd'), null);
  assert.equal(resolveStaticPath(root, '/..%2Fetc/passwd'), null);
  assert.equal(resolveStaticPath(root, '/.git/config'), null);
  assert.equal(resolveStaticPath(root, '/%00'), null);
});
