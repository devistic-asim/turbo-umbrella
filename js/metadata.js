import { concatBytes } from './format.js';

function unsupported(bytes) {
  return { bytes, changed: false, supported: false };
}

function readU32LE(bytes, offset) {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readU32BE(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

/** Remove JPEG APP1 (EXIF and XMP) and COM comment segments. ICC profiles stay. */
export function stripJpegMetadata(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return unsupported(bytes);
  const parts = [bytes.subarray(0, 2)];
  let i = 2;
  let changed = false;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) return unsupported(bytes);
    const markerStart = i;
    i += 1;
    while (i < bytes.length && bytes[i] === 0xff) i += 1;
    if (i >= bytes.length) return unsupported(bytes);
    const marker = bytes[i];
    i += 1;
    if (marker === 0xd9 || marker === 0xda) {
      parts.push(bytes.subarray(markerStart));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(bytes.subarray(markerStart, i));
      continue;
    }
    if (i + 2 > bytes.length) return unsupported(bytes);
    const length = (bytes[i] << 8) | bytes[i + 1];
    if (length < 2 || i + length > bytes.length) return unsupported(bytes);
    const next = i + length;
    if (marker === 0xe1 || marker === 0xfe) changed = true;
    else parts.push(bytes.subarray(markerStart, next));
    i = next;
  }
  if (!changed) return { bytes, changed: false, supported: true };
  return { bytes: concatBytes(parts), changed: true, supported: true };
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);

function isPng(bytes) {
  return bytes.length > 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
}

/** Remove PNG text and eXIf chunks. Image data and color profiles stay. */
export function stripPngMetadata(bytes) {
  if (!isPng(bytes)) return unsupported(bytes);
  const parts = [bytes.subarray(0, 8)];
  let i = 8;
  let changed = false;
  while (i + 12 <= bytes.length) {
    const length = readU32BE(bytes, i);
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    const end = i + 12 + length;
    if (end > bytes.length) return unsupported(bytes);
    if (PNG_DROP.has(type)) changed = true;
    else parts.push(bytes.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  if (i !== bytes.length) return unsupported(bytes);
  if (!changed) return { bytes, changed: false, supported: true };
  return { bytes: concatBytes(parts), changed: true, supported: true };
}

function isWebp(bytes) {
  return bytes.length > 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
}

/** Remove WebP EXIF and XMP chunks and clear those feature flags. */
export function stripWebpMetadata(bytes) {
  if (!isWebp(bytes)) return unsupported(bytes);
  const parts = [];
  let i = 12;
  let changed = false;
  let vp8xIndex = -1;
  while (i + 8 <= bytes.length) {
    const type = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
    const size = readU32LE(bytes, i + 4);
    const padded = i + 8 + size + (size & 1);
    if (padded > bytes.length) return unsupported(bytes);
    if (type === 'EXIF' || type === 'XMP ') changed = true;
    else {
      if (type === 'VP8X') vp8xIndex = parts.length;
      parts.push(bytes.subarray(i, padded));
    }
    i = padded;
  }
  if (i !== bytes.length) return unsupported(bytes);
  if (!changed) return { bytes, changed: false, supported: true };
  if (vp8xIndex >= 0) {
    const vp8x = new Uint8Array(parts[vp8xIndex]);
    if (vp8x.length >= 9) vp8x[8] = vp8x[8] & ~0x08 & ~0x04;
    parts[vp8xIndex] = vp8x;
  }
  const body = concatBytes(parts);
  const file = new Uint8Array(12 + body.length);
  file.set(bytes.subarray(0, 4), 0);
  file.set([0x57, 0x45, 0x42, 0x50], 8);
  file.set(body, 12);
  const riffSize = file.length - 8;
  file[4] = riffSize & 255;
  file[5] = (riffSize >>> 8) & 255;
  file[6] = (riffSize >>> 16) & 255;
  file[7] = (riffSize >>> 24) & 255;
  return { bytes: file, changed: true, supported: true };
}

export function stripMetadata(bytes, mime) {
  if (mime === 'image/jpeg') return stripJpegMetadata(bytes);
  if (mime === 'image/png') return stripPngMetadata(bytes);
  if (mime === 'image/webp') return stripWebpMetadata(bytes);
  return unsupported(bytes);
}
