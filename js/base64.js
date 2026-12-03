const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const DECODE = new Int16Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i += 1) DECODE[ALPHABET.charCodeAt(i)] = i;

/** Warn once a copied Base64 string reaches about 1.1 MB of text. */
export const LARGE_BASE64_CHARS = 1_500_000;

export function bytesToBase64(bytes) {
  const parts = [];
  let buffer = '';
  const flushAt = 1 << 15;
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    buffer += ALPHABET[(triple >>> 18) & 63];
    buffer += ALPHABET[(triple >>> 12) & 63];
    buffer += i + 1 < bytes.length ? ALPHABET[(triple >>> 6) & 63] : '=';
    buffer += i + 2 < bytes.length ? ALPHABET[triple & 63] : '=';
    if (buffer.length >= flushAt) {
      parts.push(buffer);
      buffer = '';
    }
  }
  if (buffer) parts.push(buffer);
  return parts.join('');
}

export function base64ToBytes(text) {
  let clean = String(text).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!clean) return new Uint8Array(0);
  const padAt = clean.indexOf('=');
  if (padAt >= 0) {
    const pad = clean.length - padAt;
    if (pad > 2 || !clean.endsWith('='.repeat(pad))) throw new Error('BAD_BASE64');
  }
  if (clean.length % 4 === 1) throw new Error('BAD_BASE64');
  if (clean.length % 4 !== 0) clean += '='.repeat(4 - (clean.length % 4));
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((clean.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const vals = [0, 0, 0, 0];
    for (let k = 0; k < 4; k += 1) {
      const ch = clean[i + k];
      if (ch === '=') {
        if (k < 2) throw new Error('BAD_BASE64');
        continue;
      }
      const code = clean.charCodeAt(i + k);
      const value = code < 128 ? DECODE[code] : -1;
      if (value < 0) throw new Error('BAD_BASE64');
      vals[k] = value;
    }
    const triple = (vals[0] << 18) | (vals[1] << 12) | (vals[2] << 6) | vals[3];
    out[o++] = (triple >>> 16) & 255;
    if (clean[i + 2] !== '=') out[o++] = (triple >>> 8) & 255;
    if (clean[i + 3] !== '=') out[o++] = triple & 255;
  }
  if (o !== out.length) throw new Error('BAD_BASE64');
  return out;
}

export function base64Length(byteLength) {
  if (!byteLength) return 0;
  return 4 * Math.ceil(byteLength / 3);
}

export function isLargeBase64(byteLength) {
  return base64Length(byteLength) >= LARGE_BASE64_CHARS;
}
