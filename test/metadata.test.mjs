import assert from 'node:assert/strict';
import test from 'node:test';
import { stripJpegMetadata, stripPngMetadata, stripWebpMetadata } from '../js/metadata.js';
import { encodePng } from './png.mjs';

function u32le(value) {
  return [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255];
}

test('jpeg strip removes APP1 and comments and keeps the image markers', () => {
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, 1, 2];
  const app1Len = app1.length + 2;
  const original = Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46,
    0xff, 0xe1, (app1Len >> 8) & 255, app1Len & 255, ...app1,
    0xff, 0xfe, 0x00, 0x05, 0x41, 0x42, 0x43,
    0xff, 0xda, 0x00, 0x02,
    0x11, 0xff, 0xd9,
  ]);
  const stripped = stripJpegMetadata(original);
  assert.equal(stripped.supported, true);
  assert.equal(stripped.changed, true);
  assert.ok(stripped.bytes.length < original.length);
  assert.equal(stripped.bytes[0], 0xff);
  assert.equal(stripped.bytes[1], 0xd8);
  assert.equal(stripped.bytes.at(-2), 0xff);
  assert.equal(stripped.bytes.at(-1), 0xd9);
  assert.equal(new TextDecoder().decode(stripped.bytes).includes('Exif'), false);
  assert.ok(stripped.bytes.includes(0x4a));
});

test('png strip removes a text chunk and leaves the pixels', () => {
  const pixels = Uint8Array.from([
    32, 182, 131, 255,
    59, 193, 230, 255,
    255, 235, 91, 255,
    30, 41, 59, 255,
  ]);
  const text = new TextEncoder().encode('Comment\0hello secret');
  const original = encodePng(2, 2, pixels, [{ type: 'tEXt', data: text }]);
  const clean = encodePng(2, 2, pixels);
  const stripped = stripPngMetadata(original);
  assert.equal(stripped.changed, true);
  assert.deepEqual(stripped.bytes, clean);
  assert.equal(stripPngMetadata(clean).changed, false);
});

test('webp strip removes EXIF and clears the feature flag', () => {
  const chunk = (tag, data) => {
    const pad = data.length % 2 ? [0] : [];
    return [...Buffer.from(tag, 'ascii'), ...u32le(data.length), ...data, ...pad];
  };
  const vp8x = [0x08, 0, 0, 0, 1, 0, 0, 1, 0, 0];
  const body = [
    ...chunk('VP8X', vp8x),
    ...chunk('EXIF', [9, 9, 9, 9]),
    ...chunk('VP8 ', [1, 2, 3, 4, 5]),
  ];
  const file = Uint8Array.from([
    ...Buffer.from('RIFF', 'ascii'),
    ...u32le(4 + body.length),
    ...Buffer.from('WEBP', 'ascii'),
    ...body,
  ]);
  const stripped = stripWebpMetadata(file);
  assert.equal(stripped.changed, true);
  const text = Buffer.from(stripped.bytes).toString('binary');
  assert.equal(text.includes('EXIF'), false);
  assert.ok(text.includes('VP8X'));
  assert.ok(text.includes('VP8 '));
  const vp8xAt = text.indexOf('VP8X');
  assert.equal(stripped.bytes[vp8xAt + 8] & 0x08, 0);
  const riffSize = stripped.bytes[4] | (stripped.bytes[5] << 8) | (stripped.bytes[6] << 16) | (stripped.bytes[7] << 24);
  assert.equal(riffSize, stripped.bytes.length - 8);
});
