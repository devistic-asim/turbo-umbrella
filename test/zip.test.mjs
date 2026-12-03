import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crc32 } from '../js/crc32.js';
import { buildZip } from '../js/zip.js';

test('crc32 matches the known check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zip writer passes unzip and returns the original bytes', () => {
  const hello = new TextEncoder().encode('pictures stay here');
  const binary = Uint8Array.from([0, 255, 10, 13, 127]);
  const zip = buildZip([
    { name: 'hello.txt', bytes: hello },
    { name: 'images/my photo.bin', bytes: binary },
  ], new Date(2026, 11, 3, 12, 0, 0));
  const dir = mkdtempSync(path.join(tmpdir(), 'pics-zip-'));
  const zipPath = path.join(dir, 'library.zip');
  try {
    writeFileSync(zipPath, zip);
    const checked = spawnSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
    assert.equal(checked.status, 0, checked.stderr || checked.stdout);
    const text = spawnSync('unzip', ['-p', zipPath, 'hello.txt']);
    assert.equal(text.status, 0);
    assert.deepEqual(new Uint8Array(text.stdout), hello);
    const bytes = spawnSync('unzip', ['-p', zipPath, 'images/my photo.bin']);
    assert.equal(bytes.status, 0);
    assert.deepEqual(new Uint8Array(bytes.stdout), binary);
    const listing = spawnSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
    assert.match(listing.stdout, /hello\.txt/);
    assert.match(listing.stdout, /images\/my photo\.bin/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('zip writer rejects unsafe names', () => {
  assert.throws(() => buildZip([{ name: '../secret.txt', bytes: new Uint8Array([1]) }]), /BAD_ZIP_NAME/);
  assert.throws(() => buildZip([{ name: '/tmp/a.txt', bytes: new Uint8Array([1]) }]), /BAD_ZIP_NAME/);
});
