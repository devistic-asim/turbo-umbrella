import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBackup, buildZipEntries, parseBackup } from '../js/backup.js';
import { encodePng } from './png.mjs';

test('JSON backup round trip restores bytes and fields', () => {
  const bytes = encodePng(2, 2, Uint8Array.from([
    30, 41, 59, 255, 255, 235, 91, 255,
    32, 182, 131, 255, 59, 193, 230, 255,
  ]));
  const album = { id: 'alb_trip1234', name: 'Trip', createdAt: 10 };
  const image = {
    id: 'img_door1234',
    name: 'Door',
    notes: 'front',
    tags: ['home', 'home', ' scan '],
    albumId: album.id,
    favourite: true,
    createdAt: 20,
    updatedAt: 21,
    width: 2,
    height: 2,
    mime: 'image/png',
    originalBytes: 99,
    exifStripped: true,
    bytes,
  };
  const backup = buildBackup([album], [image], '2026-12-03T00:00:00.000Z');
  const parsed = parseBackup(JSON.stringify(backup));
  assert.equal(parsed.albums[0].name, 'Trip');
  assert.equal(parsed.images[0].favourite, true);
  assert.deepEqual(parsed.images[0].tags, ['home', 'scan']);
  assert.deepEqual(parsed.images[0].bytes, bytes);
  assert.equal(parsed.exportedAt, '2026-12-03T00:00:00.000Z');
});

test('backup parser rejects a foreign file', () => {
  assert.throws(() => parseBackup('{"format":"other","version":1}'), /BAD_BACKUP/);
  assert.throws(() => parseBackup('{'), /BAD_BACKUP/);
});

test('zip manifest points at image files and does not inline base64', () => {
  const bytes = Uint8Array.from([1, 2, 3, 4]);
  const entries = buildZipEntries([], [{
    id: 'img_door1234',
    name: 'Door',
    notes: '',
    tags: [],
    albumId: null,
    favourite: false,
    createdAt: 1,
    updatedAt: 1,
    width: 1,
    height: 1,
    mime: 'image/png',
    originalBytes: 4,
    exifStripped: false,
    bytes,
  }]);
  const names = entries.map((entry) => entry.name);
  assert.deepEqual(names, ['manifest.json', 'images/img_door1234.png']);
  const manifest = JSON.parse(new TextDecoder().decode(entries[0].bytes));
  assert.equal(manifest.format, 'devistic-pictures-zip');
  assert.equal(manifest.images[0].file, 'images/img_door1234.png');
  assert.equal(manifest.images[0].dataBase64, undefined);
  assert.deepEqual(entries[1].bytes, bytes);
});
