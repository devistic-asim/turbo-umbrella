import { base64ToBytes, bytesToBase64 } from './base64.js';

const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;

function oneLine(name) {
  const text = String(name || 'Picture').replace(/[\r\n]+/g, ' ').trim();
  return text || 'Picture';
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Accept a data URI or raw Base64. Percent-encoded data URIs are decoded.
 * The caller decides whether the bytes are a picture.
 */
export function parseDataUriOrBase64(input) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new Error('EMPTY');
  if (/^data:/i.test(raw)) {
    const compact = raw.replace(/\s+/g, '');
    const comma = compact.indexOf(',');
    if (comma < 5) throw new Error('BAD_DATA_URI');
    const header = compact.slice(5, comma);
    const data = compact.slice(comma + 1);
    const parts = header.split(';').map((part) => part.trim()).filter(Boolean);
    let mime = 'application/octet-stream';
    let base64 = false;
    for (const part of parts) {
      if (/^base64$/i.test(part)) base64 = true;
      else if (MIME.test(part)) mime = part.toLowerCase();
      else if (/^charset=/i.test(part)) continue;
      else throw new Error('BAD_DATA_URI');
    }
    if (!base64) {
      let decoded;
      try { decoded = decodeURIComponent(data); }
      catch { throw new Error('BAD_DATA_URI'); }
      return { mime, bytes: new TextEncoder().encode(decoded), base64: false };
    }
    return { mime, bytes: base64ToBytes(data), base64: true };
  }
  return { mime: '', bytes: base64ToBytes(raw.replace(/\s+/g, '')), base64: true };
}

export function toDataUri(mime, bytes) {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export function useSnippets(name, mime, base64) {
  const safeMime = MIME.test(mime) ? mime : 'application/octet-stream';
  const uri = `data:${safeMime};base64,${base64}`;
  const plain = oneLine(name);
  const alt = escapeHtml(plain).replace(/[\[\]]/g, '');
  const markdownAlt = plain.replace(/[\[\]]/g, '');
  return {
    dataUri: uri,
    raw: base64,
    html: `<img alt="${alt}" src="${uri}">`,
    markdown: `![${markdownAlt}](${uri})`,
    css: `background-image: url("${uri}");`,
  };
}
