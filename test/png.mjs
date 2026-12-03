import { deflateSync } from 'node:zlib';
import { crc32 } from '../js/crc32.js';

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

export function encodePng(width, height, rgba, extras = []) {
  if (rgba.length !== width * height * 4) throw new Error('PNG pixel buffer has the wrong size');
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), row + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    ...extras.map((extra) => chunk(extra.type, extra.data)),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ];
  return new Uint8Array(Buffer.concat(parts));
}

export function canvas(width, height) {
  const data = new Uint8Array(width * height * 4);
  const paint = (x, y, color) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const offset = (y * width + x) * 4;
    data[offset] = color[0];
    data[offset + 1] = color[1];
    data[offset + 2] = color[2];
    data[offset + 3] = color[3] ?? 255;
  };
  return {
    data,
    fill(color) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) paint(x, y, color);
      }
    },
    rect(x, y, w, h, color) {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      for (let yy = y0; yy < y0 + h; yy += 1) {
        for (let xx = x0; xx < x0 + w; xx += 1) paint(xx, yy, color);
      }
    },
    circle(cx, cy, radius, color) {
      const r2 = radius * radius;
      for (let y = Math.floor(cy - radius); y <= cy + radius; y += 1) {
        for (let x = Math.floor(cx - radius); x <= cx + radius; x += 1) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy <= r2) paint(x, y, color);
        }
      }
    },
    triangle(a, b, c, color) {
      const minX = Math.floor(Math.min(a[0], b[0], c[0]));
      const maxX = Math.ceil(Math.max(a[0], b[0], c[0]));
      const minY = Math.floor(Math.min(a[1], b[1], c[1]));
      const maxY = Math.ceil(Math.max(a[1], b[1], c[1]));
      const area = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      const whole = area(a, b, c);
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const p = [x, y];
          const ab = area(a, b, p);
          const bc = area(b, c, p);
          const ca = area(c, a, p);
          if (whole >= 0 ? (ab >= 0 && bc >= 0 && ca >= 0) : (ab <= 0 && bc <= 0 && ca <= 0)) paint(x, y, color);
        }
      }
    },
  };
}

export const NAVY = [30, 41, 59, 255];
export const LIGHT = [245, 249, 252, 255];
export const GREEN = [32, 182, 131, 255];
export const CYAN = [59, 193, 230, 255];
export const YELLOW = [255, 235, 91, 255];
export const SLATE = [99, 114, 133, 255];

export function drawMark(size) {
  const art = canvas(size, size);
  art.fill(NAVY);
  const margin = Math.round(size * 0.16);
  art.rect(margin, margin, size - margin * 2, size - margin * 2, LIGHT);
  art.circle(size * 0.38, size * 0.38, size * 0.08, YELLOW);
  art.triangle(
    [size * 0.28, size * 0.70],
    [size * 0.50, size * 0.46],
    [size * 0.76, size * 0.70],
    GREEN,
  );
  art.rect(margin, size * 0.74, size - margin * 2, Math.max(4, size * 0.08), CYAN);
  return encodePng(size, size, art.data);
}
