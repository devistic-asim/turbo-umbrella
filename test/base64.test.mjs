import assert from 'node:assert/strict';
import test from 'node:test';
import { base64Length, base64ToBytes, bytesToBase64, isLargeBase64, LARGE_BASE64_CHARS } from '../js/base64.js';

test('base64 round trip keeps every byte', () => {
  const samples = [
    new Uint8Array(),
    Uint8Array.from([0]),
    Uint8Array.from([255]),
    Uint8Array.from([0, 255, 10, 13, 127, 128]),
  ];
  const mixed = new Uint8Array(300);
  for (let i = 0; i < mixed.length; i += 1) mixed[i] = (i * 17 + 9) & 255;
  samples.push(mixed);
  for (const bytes of samples) {
    const encoded = bytesToBase64(bytes);
    assert.equal(encoded.length, base64Length(bytes.length));
    assert.deepEqual(base64ToBytes(encoded), bytes);
    assert.deepEqual(base64ToBytes(encoded.replace(/(.{8})/g, '$1\n')), bytes);
  }
});

test('base64 accepts missing padding and url-safe characters', () => {
  const bytes = Uint8Array.from([97]);
  const encoded = bytesToBase64(bytes);
  assert.equal(encoded, 'YQ==');
  assert.deepEqual(base64ToBytes('YQ'), bytes);
  assert.deepEqual(base64ToBytes(encoded.replaceAll('+', '-').replaceAll('/', '_')), bytes);
});

test('base64 rejects garbage', () => {
  assert.throws(() => base64ToBytes('@@@@'), /BAD_BASE64/);
  assert.throws(() => base64ToBytes('abcde'), /BAD_BASE64/);
  assert.throws(() => base64ToBytes('YQ=A'), /BAD_BASE64/);
});

test('large payload warning uses the character threshold', () => {
  assert.equal(isLargeBase64(0), false);
  assert.equal(LARGE_BASE64_CHARS, 1_500_000);
  const under = 1_124_997;
  const over = 1_125_000;
  assert.ok(base64Length(under) < LARGE_BASE64_CHARS);
  assert.ok(base64Length(over) >= LARGE_BASE64_CHARS);
  assert.equal(isLargeBase64(under), false);
  assert.equal(isLargeBase64(over), true);
});
