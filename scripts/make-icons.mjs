import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function png(width, height, pixel) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y, width, height);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function mark(x, y, w, h, maskable) {
  const nx = x / w;
  const ny = y / h;
  let color = [0x1e, 0x29, 0x3b, 255];
  if (!maskable && ny > 0.84 && ny < 0.92) color = [0xff, 0xeb, 0x5b, 255];
  const cx = 0.5;
  const cy = maskable ? 0.5 : 0.44;
  const d = Math.hypot(nx - cx, ny - cy);
  const ring = maskable ? 0.30 : 0.24;
  if (maskable && d < ring && d > ring - 0.045) color = [0xff, 0xeb, 0x5b, 255];
  if (d <= (maskable ? ring - 0.045 : ring)) color = [0x20, 0xb6, 0x83, 255];
  if (d < (maskable ? 0.10 : 0.09)) color = [0xf5, 0xf9, 0xfc, 255];
  return color;
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), png(192, 192, (x, y, w, h) => mark(x, y, w, h, false)));
fs.writeFileSync(path.join(outDir, "icon-512.png"), png(512, 512, (x, y, w, h) => mark(x, y, w, h, false)));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), png(512, 512, (x, y, w, h) => mark(x, y, w, h, true)));
console.log("Wrote icons in assets/");
