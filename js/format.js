export function concatBytes(parts) {
  let size = 0;
  for (const part of parts) size += part.length;
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function utf8(text) {
  return new TextEncoder().encode(text);
}

export function utf8Text(bytes) {
  return new TextDecoder().decode(bytes);
}

const ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

export function isId(value) {
  return typeof value === 'string' && ID_RE.test(value);
}

export function newId(prefix) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

export function sniffImage(bytes) {
  if (!bytes || bytes.length < 12) {
    if (bytes && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes && bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
    if (bytes && bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
    return '';
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = utf8Text(bytes.subarray(8, Math.min(bytes.length, 32)));
    if (brand.includes('avif') || brand.includes('avis')) return 'image/avif';
  }
  return '';
}

export function extForMime(mime) {
  switch (mime) {
    case 'image/png': return 'png';
    case 'image/jpeg': return 'jpg';
    case 'image/webp': return 'webp';
    case 'image/gif': return 'gif';
    case 'image/bmp': return 'bmp';
    case 'image/avif': return 'avif';
    default: return 'img';
  }
}

export function prettyName(filename) {
  const base = String(filename || '').replace(/^.*[/\\]/, '').replace(/\.[^.]+$/, '');
  const clean = base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.slice(0, 180) || 'Picture';
}

export function downloadName(name, mime) {
  const base = prettyName(name).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);
  return `${base || 'picture'}.${extForMime(mime)}`;
}

export function normalizeTags(value) {
  const source = Array.isArray(value) ? value : String(value || '').split(',');
  const seen = new Set();
  const tags = [];
  for (const item of source) {
    const tag = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === 24) break;
  }
  return tags;
}

export function formatBytes(size) {
  const n = Number(size) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatCount(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function startOfDay(ms) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function startOfWeek(ms) {
  const date = new Date(startOfDay(ms));
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);
  return date.getTime();
}

export function startOfMonth(ms) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

export function toLocalInput(ms) {
  const date = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatWhen(ms) {
  return new Date(ms).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function formatDay(ms) {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatMonth(ms) {
  return new Date(ms).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

const TOOL_KEY = 'devistic-pictures.tools';

export function defaultToolOptions() {
  return { format: 'image/webp', quality: 0.82, maxEdge: 1920, stripExif: true };
}

export function loadToolOptions() {
  const defaults = defaultToolOptions();
  try {
    const saved = JSON.parse(localStorage.getItem(TOOL_KEY) || '{}');
    const format = ['image/webp', 'image/jpeg', 'image/png', 'original'].includes(saved.format) ? saved.format : defaults.format;
    const quality = Number(saved.quality);
    const maxEdge = Number(saved.maxEdge);
    return {
      format,
      quality: Number.isFinite(quality) ? Math.min(1, Math.max(0.1, quality)) : defaults.quality,
      maxEdge: Number.isFinite(maxEdge) ? Math.min(4096, Math.max(0, maxEdge)) : defaults.maxEdge,
      stripExif: saved.stripExif !== false,
    };
  } catch {
    return defaults;
  }
}

export function saveToolOptions(options) {
  localStorage.setItem(TOOL_KEY, JSON.stringify({
    format: options.format,
    quality: options.quality,
    maxEdge: options.maxEdge,
    stripExif: !!options.stripExif,
  }));
}
