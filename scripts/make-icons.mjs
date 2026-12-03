import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/icons');

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, paint) {
  const pixels = Buffer.alloc(size * size * 4);
  const set = (x, y, r, g, b, a = 255) => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    const i = (py * size + px) * 4;
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
    pixels[i + 3] = a;
  };
  paint(set, size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    pixels.copy(raw, row + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function fill(set, size, r, g, b) {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) set(x, y, r, g, b);
  }
}

function circle(set, cx, cy, radius, r, g, b) {
  const r2 = radius * radius;
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.ceil(cy + radius);
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.ceil(cx + radius);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) set(x, y, r, g, b);
    }
  }
}

function glyph(set, size, scale) {
  const cx = size / 2;
  const headR = size * 0.15 * scale;
  const headY = size * 0.38;
  circle(set, cx, headY, headR, 32, 182, 131);
  const shoulder = size * 0.58;
  for (let y = Math.floor(shoulder); y < size * 0.9; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5 - cx) / (size * 0.32 * scale);
      const dy = (y + 0.5 - shoulder) / (size * 0.26 * scale);
      if (dx * dx + dy * dy <= 1) set(x, y, 59, 193, 230);
    }
  }
  const tabW = Math.round(size * 0.2 * scale);
  const tabH = Math.max(4, Math.round(size * 0.055 * scale));
  const tabX = Math.round(size * 0.28);
  const tabY = Math.round(size * 0.12);
  for (let y = tabY; y < tabY + tabH; y += 1) {
    for (let x = tabX; x < tabX + tabW; x += 1) set(x, y, 255, 235, 91);
  }
}

function appIcon(set, size) {
  fill(set, size, 30, 41, 59);
  const radius = size * 0.22;
  glyph(set, size, 1);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const insetX = Math.min(x, size - 1 - x);
      const insetY = Math.min(y, size - 1 - y);
      if (insetX < radius && insetY < radius) {
        const cornerX = x < radius ? radius : size - radius;
        const cornerY = y < radius ? radius : size - radius;
        const dx = x + 0.5 - cornerX;
        const dy = y + 0.5 - cornerY;
        if (dx * dx + dy * dy > radius * radius) set(x, y, 0, 0, 0, 0);
      }
    }
  }
}

function maskable(set, size) {
  fill(set, size, 30, 41, 59);
  glyph(set, size, 0.78);
}

const fixtureDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../tests/fixtures');

function portrait(set, size) {
  fill(set, size, 30, 41, 59);
  circle(set, size / 2, size * 0.4, size * 0.2, 32, 182, 131);
  const shoulder = size * 0.62;
  for (let y = Math.floor(shoulder); y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5 - size / 2) / (size * 0.46);
      const dy = (y + 0.5 - shoulder) / (size * 0.42);
      if (dx * dx + dy * dy <= 1) set(x, y, 59, 193, 230);
    }
  }
}

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(fixtureDir, { recursive: true });
fs.writeFileSync(path.join(fixtureDir, 'example-avatar.png'), png(256, portrait));
fs.writeFileSync(path.join(outDir, 'icon-192.png'), png(192, appIcon));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), png(512, appIcon));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), png(512, maskable));
const icon = fs.readFileSync(path.join(outDir, 'icon-192.png'));
if (icon[0] !== 137 || icon.toString('ascii', 1, 4) !== 'PNG') throw new Error('PNG signature missing');
console.log('icons written');
