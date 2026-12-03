/** Draw the Roz icon as a PNG. No packages. */
import fs from "node:fs";
import path from "node:path";
import { deflateSync, crc32 } from "node:zlib";
import { fileURLToPath } from "node:url";

const NAVY = [0x1e, 0x29, 0x3b, 255];
const GREEN = [0x20, 0xb6, 0x83, 255];

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])) >>> 0, 0);
  return Buffer.concat([length, name, data, crc]);
}

function png(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    raw.set(pixels.subarray(y * size * 4, (y + 1) * size * 4), y * (size * 4 + 1) + 1);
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

function rounded(x, y, size, radius) {
  const max = size - 1;
  if (x >= radius && x <= max - radius) return true;
  if (y >= radius && y <= max - radius) return true;
  const cx = x < radius ? radius : max - radius;
  const cy = y < radius ? radius : max - radius;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function blot(pixels, size, x, y, color) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= size || py >= size) return;
  const i = (py * size + px) * 4;
  pixels[i] = color[0];
  pixels[i + 1] = color[1];
  pixels[i + 2] = color[2];
  pixels[i + 3] = color[3];
}

function disk(pixels, size, cx, cy, radius, color) {
  const r = Math.ceil(radius);
  for (let y = -r; y <= r; y += 1) {
    for (let x = -r; x <= r; x += 1) {
      if (x * x + y * y <= radius * radius) blot(pixels, size, cx + x, cy + y, color);
    }
  }
}

function stroke(pixels, size, x0, y0, x1, y1, width, color) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    disk(pixels, size, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2, color);
  }
}

function draw(size, { maskable = false } = {}) {
  const pixels = new Uint8Array(size * size * 4);
  const radius = size * (maskable ? 0 : 0.22);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!maskable && !rounded(x, y, size, radius)) continue;
      const i = (y * size + x) * 4;
      pixels[i] = NAVY[0];
      pixels[i + 1] = NAVY[1];
      pixels[i + 2] = NAVY[2];
      pixels[i + 3] = 255;
    }
  }
  const pad = maskable ? 0.28 : 0.22;
  stroke(pixels, size, size * (0.28 + pad * 0.1), size * 0.54, size * 0.44, size * 0.70, size * 0.075, GREEN);
  stroke(pixels, size, size * 0.44, size * 0.70, size * 0.74, size * 0.36, size * 0.075, GREEN);
  return png(size, pixels);
}

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../icons");
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(directory, "icon-192.png"), draw(192));
fs.writeFileSync(path.join(directory, "icon-512.png"), draw(512));
fs.writeFileSync(path.join(directory, "icon-maskable-512.png"), draw(512, { maskable: true }));
console.log("Wrote icons.");
