import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBackup, decryptBackup, DEFAULT_ITERATIONS, encryptBackup, mergeBackups, replaceBackup } from '../lib/backup.mjs';

test('the default passphrase iteration count stays high', () => {
  assert.ok(DEFAULT_ITERATIONS >= 100000);
});

test('an encrypted backup round-trips and rejects the wrong passphrase', async () => {
  const backup = buildBackup([{ id: '11111111-1111-4111-8111-111111111111', displayName: 'Aisha', updatedAt: '2026-12-03T00:00:00.000Z' }], []);
  const envelope = await encryptBackup(backup, 'correct horse', { iterations: 1000 });
  assert.equal(envelope.format, 'devistic-contacts-encrypted');
  assert.equal(envelope.iterations, 1000);
  const clear = await decryptBackup(envelope, 'correct horse');
  assert.equal(clear.contacts[0].displayName, 'Aisha');
  await assert.rejects(() => decryptBackup(envelope, 'nope'), /passphrase/);
});

test('merge keeps the newer contact and honours tombstones', () => {
  const local = [{ id: 'a', displayName: 'Local', updatedAt: '2026-12-01T00:00:00.000Z' }, { id: 'b', displayName: 'Stay', updatedAt: '2026-12-02T00:00:00.000Z' }];
  const incoming = buildBackup(
    [
      { id: 'a', displayName: 'Remote newer', updatedAt: '2026-12-03T00:00:00.000Z' },
      { id: 'b', displayName: 'Remote older', updatedAt: '2026-11-01T00:00:00.000Z' },
      { id: 'c', displayName: 'Added', updatedAt: '2026-12-03T00:00:00.000Z' },
    ],
    [{ id: 'c', deletedAt: '2026-12-04T00:00:00.000Z' }, { id: 'b', deletedAt: '2026-12-01T00:00:00.000Z' }],
  );
  const merged = mergeBackups(local, [], incoming);
  const byId = Object.fromEntries(merged.contacts.map((contact) => [contact.id, contact.displayName]));
  assert.equal(byId.a, 'Remote newer');
  assert.equal(byId.b, 'Stay');
  assert.equal(byId.c, undefined);
  assert.ok(merged.tombstones.some((item) => item.id === 'c'));
});

test('replace drops tombstoned contacts', () => {
  const incoming = buildBackup(
    [{ id: 'a', displayName: 'Ada', updatedAt: '2026-12-01T00:00:00.000Z' }],
    [{ id: 'a', deletedAt: '2026-12-02T00:00:00.000Z' }],
  );
  const replaced = replaceBackup(incoming);
  assert.equal(replaced.contacts.length, 0);
  assert.equal(replaced.tombstones.length, 1);
});
