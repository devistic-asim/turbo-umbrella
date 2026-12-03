import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBackupSize, assertRepoPath, contentsUrl, githubHeaders, MAX_GITHUB_BYTES, putBody } from '../lib/github.mjs';

test('contents URL targets the user repo and keeps the token out of it', () => {
  const url = contentsUrl({ owner: 'ada', repo: 'private-contacts', path: 'contacts/backup.json', branch: 'main' });
  assert.equal(url, 'https://api.github.com/repos/ada/private-contacts/contents/contacts/backup.json?ref=main');
  const headers = githubHeaders('github_pat_example');
  assert.equal(headers.Authorization, 'Bearer github_pat_example');
  assert.equal(url.includes('github_pat'), false);
});

test('a put body carries the existing sha when updating', () => {
  assert.deepEqual(putBody({ message: 'Backup', contentBase64: 'YQ==', sha: 'abc', branch: 'main' }), {
    message: 'Backup',
    content: 'YQ==',
    sha: 'abc',
    branch: 'main',
  });
});

test('repo paths reject traversal and oversized backups', () => {
  assert.throws(() => assertRepoPath({ owner: 'ada', repo: 'book', path: '../secrets', branch: 'main' }), /path/);
  assert.throws(() => githubHeaders('token with space'), /token/);
  const big = 'x'.repeat(MAX_GITHUB_BYTES + 1);
  assert.throws(() => assertBackupSize(big), /contents API/);
});
