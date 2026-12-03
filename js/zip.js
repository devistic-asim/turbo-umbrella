import { crc32 } from './crc32.js';
import { concatBytes } from './format.js';

function dosFields(date) {
  const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.min(2107, Math.max(1980, when.getFullYear()));
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (Math.floor(when.getSeconds() / 2));
  const day = ((year - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  return { time, day };
}

function checkName(name) {
  if (typeof name !== 'string' || !name || name.length > 240) throw new Error('BAD_ZIP_NAME');
  if (name.startsWith('/') || name.includes('\\') || name.includes('\0')) throw new Error('BAD_ZIP_NAME');
  if (name.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('BAD_ZIP_NAME');
}

/**
 * Store-only ZIP (method 0). No compression library.
 * Names are marked UTF-8. The 4 GB ZIP64 limit is rejected instead of wrapped.
 */
export function buildZip(entries, now = new Date()) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('EMPTY_ZIP');
  if (entries.length > 65535) throw new Error('ZIP_TOO_MANY');
  const { time, day } = dosFields(now);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    checkName(entry.name);
    const bytes = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes || []);
    if (bytes.length > 0xffffffff) throw new Error('ZIP_TOO_BIG');
    const name = new TextEncoder().encode(entry.name);
    const crc = crc32(bytes);
    const local = new Uint8Array(30 + name.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, time, true);
    view.setUint16(12, day, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, bytes.length, true);
    view.setUint32(22, bytes.length, true);
    view.setUint16(26, name.length, true);
    view.setUint16(28, 0, true);
    local.set(name, 30);
    locals.push(local, bytes);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, time, true);
    centralView.setUint16(14, day, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, bytes.length, true);
    centralView.setUint32(24, bytes.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length + bytes.length;
    if (offset > 0xffffffff) throw new Error('ZIP_TOO_BIG');
  }
  const centralBytes = concatBytes(centrals);
  if (centralBytes.length > 0xffffffff) throw new Error('ZIP_TOO_BIG');
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralBytes.length, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);
  return concatBytes([...locals, centralBytes, end]);
}
