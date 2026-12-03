import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

function crc(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
}

function png(size, pixels) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0;
    pixels.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function inside(x, y, size, radius) {
  if (x >= radius && x < size - radius && y >= 0 && y < size) return true;
  if (y >= radius && y < size - radius && x >= 0 && x < size) return true;
  const corners = [[radius, radius], [size - radius - 1, radius], [radius, size - radius - 1], [size - radius - 1, size - radius - 1]];
  return corners.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2);
}

function draw(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const radius = Math.round(size * 0.22);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2 - size * 0.02;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      if (!inside(x, y, size, radius)) continue;
      let color = [30, 41, 59, 255];
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= (size * 0.2) ** 2) color = [32, 182, 131, 255];
      if (dx * dx + (dy + size * 0.03) ** 2 <= (size * 0.055) ** 2) color = [30, 41, 59, 255];
      if (Math.abs(dx) <= size * 0.035 && dy > size * 0.01 && dy < size * 0.16) color = [30, 41, 59, 255];
      pixels[offset] = color[0];
      pixels[offset + 1] = color[1];
      pixels[offset + 2] = color[2];
      pixels[offset + 3] = color[3];
    }
  }
  return pixels;
}

const outputs = [
  ["icons/icon192.png", 192],
  ["icons/icon512.png", 512],
  ["extension/icons/icon16.png", 16],
  ["extension/icons/icon32.png", 32],
  ["extension/icons/icon48.png", 48],
  ["extension/icons/icon128.png", 128],
];
mkdirSync("icons", { recursive: true });
mkdirSync("extension/icons", { recursive: true });
for (const [file, size] of outputs) writeFileSync(file, png(size, draw(size)));
