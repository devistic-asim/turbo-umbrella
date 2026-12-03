import assert from 'node:assert/strict';
import test from 'node:test';
import { decryptBytes, encryptBytes } from '../js/crypto-box.js';
import { parseLibraryManifest, safeSyncTarget } from '../js/library.js';

test('passphrase encryption round trip', async () => {
  const bytes = Uint8Array.from([1, 2, 3, 4, 255, 0, 9]);
  const sealed = await encryptBytes(bytes, 'a long passphrase');
  assert.equal(Buffer.from(sealed.subarray(0, 4)).toString('ascii'), 'DPIC');
  assert.deepEqual(await decryptBytes(sealed, 'a long passphrase'), bytes);
  await assert.rejects(decryptBytes(sealed, 'wrong'), /DECRYPT_FAILED/);
  await assert.rejects(decryptBytes(bytes, 'a long passphrase'), /NOT_ENCRYPTED/);
});

test('library manifest keeps relative image paths', () => {
  const manifest = parseLibraryManifest(JSON.stringify({
    format: 'devistic-pictures-library',
    version: 1,
    encrypted: false,
    albums: [{ id: 'alb_trip1234', name: 'Trip', createdAt: 1 }],
    images: [{
      id: 'img_door1234',
      name: 'Door',
      notes: '',
      tags: ['a'],
      albumId: 'alb_trip1234',
      favourite: false,
      createdAt: 2,
      updatedAt: 2,
      width: 1,
      height: 1,
      mime: 'image/webp',
      originalBytes: 10,
      exifStripped: true,
      file: 'images/img_door1234.webp',
    }],
  }));
  assert.equal(manifest.images[0].file, 'images/img_door1234.webp');
  assert.throws(() => parseLibraryManifest('{"format":"devistic-pictures-library","version":1,"albums":[],"images":[{"id":"img_door1234","name":"x","mime":"image/png","createdAt":1,"file":"../secret"}]}'), /BAD_LIBRARY/);
});

test('github target rejects odd names', () => {
  assert.deepEqual(safeSyncTarget({ owner: 'ada', repo: 'pics', branch: 'main' }), { owner: 'ada', repo: 'pics', branch: 'main' });
  assert.throws(() => safeSyncTarget({ owner: '../ada', repo: 'pics', branch: 'main' }), /BAD_TARGET/);
  assert.throws(() => safeSyncTarget({ owner: 'ada', repo: 'pics', branch: '..' }), /BAD_TARGET/);
});
