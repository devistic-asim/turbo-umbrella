import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.18;
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = row + 1 + x * 4;
      let outside = false;
      const corners = [
        [radius, radius],
        [size - radius, radius],
        [radius, size - radius],
        [size - radius, size - radius],
      ];
      for (const [cx, cy] of corners) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const inCornerBox = (cx < size / 2 ? x < radius : x >= size - radius)
          && (cy < size / 2 ? y < radius : y >= size - radius);
        if (inCornerBox && dx * dx + dy * dy > radius * radius) outside = true;
      }
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;
      if (!outside) {
        red = 0x1e;
        green = 0x29;
        blue = 0x3b;
        alpha = 255;
        const left = size * 0.36;
        const right = size * 0.64;
        const top = size * 0.16;
        const bottom = size * 0.86;
        const mid = size / 2;
        const inRibbon = x >= left && x < right && y >= top && y < bottom;
        const notch = y > size * 0.68 && Math.abs(x + 0.5 - mid) < (y - size * 0.68) * 0.85 && y < bottom;
        if (inRibbon && !notch) {
          red = 0xff;
          green = 0xeb;
          blue = 0x5b;
        }
        const dotX = x + 0.5 - size * 0.74;
        const dotY = y + 0.5 - size * 0.28;
        if (dotX * dotX + dotY * dotY < (size * 0.07) ** 2) {
          red = 0x20;
          green = 0xb6;
          blue = 0x83;
        }
      }
      raw[i] = red;
      raw[i + 1] = green;
      raw[i + 2] = blue;
      raw[i + 3] = alpha;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const sizes = [16, 32, 48, 128, 192, 512];
for (const dir of [path.join(root, "icons"), path.join(root, "extension", "icons")]) {
  fs.mkdirSync(dir, { recursive: true });
  for (const size of sizes) fs.writeFileSync(path.join(dir, `icon-${size}.png`), png(size));
}
