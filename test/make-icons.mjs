import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawMark } from './png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'icons');
await mkdir(dir, { recursive: true });
await writeFile(path.join(dir, 'favicon.png'), drawMark(64));
await writeFile(path.join(dir, 'icon-192.png'), drawMark(192));
await writeFile(path.join(dir, 'icon-512.png'), drawMark(512));
console.log('Wrote icons.');
