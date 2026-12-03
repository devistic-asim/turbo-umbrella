export function bytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  const size = 0x8000;
  for (let i = 0; i < view.length; i += size) {
    bin += String.fromCharCode(...view.subarray(i, i + size));
  }
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/\s/g, '');
  if (!clean) return new Uint8Array();
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function utf8ToBase64(text) {
  return bytesToBase64(new TextEncoder().encode(String(text ?? '')));
}

export function base64ToUtf8(b64) {
  return new TextDecoder().decode(base64ToBytes(b64));
}
