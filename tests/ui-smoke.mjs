/**
 * Headless UI check against the local server and the live pet APIs.
 * Needs Chrome and playwright-core (not a dependency of the page).
 *
 *   npm install --prefix /tmp/pet-pics-ui playwright-core
 *   node tests/ui-smoke.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOST, createServer } from '../server/local-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.env.PET_PICS_SHOTS || '/opt/cursor/artifacts';
fs.mkdirSync(outDir, { recursive: true });

const playwrightUrl = process.env.PET_PICS_PLAYWRIGHT
  || '/tmp/pet-pics-ui/node_modules/playwright-core/index.mjs';
const { chromium } = await import(playwrightUrl);
const server = createServer();
await new Promise((resolve) => server.listen(0, HOST, resolve));
const port = server.address().port;
const base = `http://${HOST}:${port}/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});

async function waitForPhoto(previous = '') {
  await page.waitForFunction((last) => {
    const img = document.querySelector('#photo');
    return img && !img.hidden && img.complete && img.naturalWidth > 20 && img.src !== last;
  }, previous, { timeout: 30000 });
  return page.locator('#photo').getAttribute('src');
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const first = await waitForPhoto();
  const firstHost = new URL(first).hostname;
  console.log('first', firstHost, first);
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('#potd img')];
    return imgs.filter((img) => img.complete && img.naturalWidth > 20).length >= 3;
  }, null, { timeout: 40000 });
  await page.screenshot({ path: path.join(outDir, 'screenshot_pet_pics_loaded.png'), fullPage: true });

  await page.getByRole('button', { name: 'Dogs', exact: true }).click();
  await page.locator('#breed-input').fill('husky');
  await page.getByRole('option', { name: 'Husky', exact: true }).click();
  await page.waitForFunction(() => {
    const img = document.querySelector('#photo');
    return img && !img.hidden && img.complete && img.naturalWidth > 20 && /husky/i.test(img.currentSrc || img.src);
  }, null, { timeout: 30000 });
  const husky = await page.locator('#photo').getAttribute('src');
  console.log('husky', husky);
  await page.screenshot({ path: path.join(outDir, 'screenshot_pet_pics_husky.png') });

  await page.getByRole('button', { name: 'Foxes', exact: true }).click();
  await page.waitForFunction(() => {
    const img = document.querySelector('#photo');
    return img && !img.hidden && img.complete && img.naturalWidth > 20 && (img.currentSrc || img.src).includes('randomfox.ca');
  }, null, { timeout: 30000 });
  const fox = await page.locator('#photo').getAttribute('src');
  console.log('fox', fox);
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.screenshot({ path: path.join(outDir, 'screenshot_pet_pics_fox_dark.png') });

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForFunction(() => {
    const note = document.querySelector('#note')?.textContent || '';
    return note.includes('copy was stored');
  }, null, { timeout: 20000 });
  const blobSaved = await page.evaluate(async () => {
    const row = JSON.parse(localStorage.getItem('pet-pics-favourites') || '[]')[0];
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pet-pics');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const blob = await new Promise((resolve, reject) => {
      const tx = db.transaction('blobs', 'readonly');
      const request = tx.objectStore('blobs').get(row.url);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return blob ? blob.size : 0;
  });
  console.log('favourite blob bytes', blobSaved);
  if (blobSaved < 1000) throw new Error('fox favourite was not stored in IndexedDB');

  await page.getByRole('button', { name: 'Grid', exact: true }).click();
  await page.locator('#grid-list img').first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('#grid-list img')];
    return images.filter((img) => img.complete && img.naturalWidth > 20).length >= 4;
  }, null, { timeout: 40000 });
  await page.screenshot({ path: path.join(outDir, 'screenshot_pet_pics_grid.png'), fullPage: true });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(base, { waitUntil: 'domcontentloaded' });
  await mobile.waitForFunction(() => {
    const img = document.querySelector('#photo');
    return img && !img.hidden && img.complete && img.naturalWidth > 20;
  }, null, { timeout: 30000 });
  await mobile.screenshot({ path: path.join(outDir, 'screenshot_pet_pics_mobile.png') });
  await mobile.close();

  const ignored = errors.filter((line) => !/Failed to load resource/i.test(line));
  if (ignored.length) {
    console.error(ignored.join('\n'));
    throw new Error('page errors');
  }
  console.log('ui smoke ok', firstHost);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
