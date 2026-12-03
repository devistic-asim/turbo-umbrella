import { spawn } from 'node:child_process';
import { randomFillSync } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bytesToBase64 } from '../../js/base64.js';
import { startServer } from '../../server/local-server.mjs';
import { canvas, CYAN, encodePng, GREEN, LIGHT, NAVY, SLATE, YELLOW } from '../png.mjs';

const artifacts = [];
const port = 8791;
const debugPort = 9333;

function scene(width, height, draw) {
  const art = canvas(width, height);
  draw(art);
  return encodePng(width, height, art.data);
}

const samples = [
  ['sun-gate.png', scene(640, 400, (art) => {
    art.fill(NAVY);
    art.circle(180, 120, 54, YELLOW);
    art.rect(0, 300, 640, 100, CYAN);
  })],
  ['green-hill.png', scene(640, 400, (art) => {
    art.fill(LIGHT);
    art.rect(0, 220, 640, 180, GREEN);
    art.circle(500, 80, 36, YELLOW);
  })],
  ['slate-window.png', scene(480, 480, (art) => {
    art.fill(SLATE);
    art.rect(70, 70, 340, 250, LIGHT);
    art.rect(70, 340, 340, 40, CYAN);
  })],
  ['yellow-field.png', scene(520, 360, (art) => {
    art.fill(YELLOW);
    art.rect(40, 40, 180, 180, NAVY);
    art.circle(360, 200, 70, GREEN);
  })],
];

const noise = canvas(720, 720);
randomFillSync(noise.data);
for (let i = 3; i < noise.data.length; i += 4) noise.data[i] = 255;
const noisePng = encodePng(720, 720, noise.data);
if (noisePng.length < 1_125_000) throw new Error(`Sample noise image is too small (${noisePng.length}).`);

function cdp(socket) {
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const messageId = id + 1;
    id = messageId;
    pending.set(messageId, { resolve, reject });
    const message = { id: messageId, method, params };
    if (sessionId) message.sessionId = sessionId;
    socket.send(JSON.stringify(message));
  });
}

async function waitForJson(url) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch { /* chrome is still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Chrome did not open ${url}`);
}

const server = await startServer({ port });
const userData = await mkdtemp(path.join(tmpdir(), 'pics-chrome-'));
const work = await mkdtemp(path.join(tmpdir(), 'pics-samples-'));
const chrome = spawn('google-chrome', [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--no-first-run',
  '--disable-extensions',
  '--hide-scrollbars',
  '--window-size=1280,900',
  `--user-data-dir=${userData}`,
  `--remote-debugging-port=${debugPort}`,
  '--remote-allow-origins=*',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeLog = '';
chrome.stderr.on('data', (chunk) => { chromeLog += chunk.toString(); });

try {
  const files = [];
  for (const [name, bytes] of samples) {
    const file = path.join(work, name);
    await writeFile(file, bytes);
    files.push(file);
  }
  const noiseFile = path.join(work, 'noise-sample.png');
  await writeFile(noiseFile, noisePng);
  const tiny = scene(32, 24, (art) => {
    art.fill(GREEN);
    art.circle(16, 12, 8, YELLOW);
  });
  const dataUri = `data:image/png;base64,${bytesToBase64(tiny)}`;

  const version = await waitForJson(`http://127.0.0.1:${debugPort}/json/version`);
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });
  const send = cdp(socket);
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params = {}) => send(method, params, sessionId);

  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || expression);
    }
    return result.result?.value;
  }
  async function waitFor(expression, timeout = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await evaluate(`Boolean(${expression})`)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${expression}`);
  }
  async function click(selector) {
    const ok = await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return false; node.click(); return true; })()`);
    if (!ok) throw new Error(`Missing ${selector}`);
  }
  async function shot(name) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    artifacts.push({ name, data });
  }
  async function chooseFiles(selector, paths) {
    const documentNode = await call('DOM.getDocument', { depth: 0 });
    const found = await call('DOM.querySelector', { nodeId: documentNode.root.nodeId, selector });
    if (!found.nodeId) throw new Error(`Missing ${selector}`);
    await call('DOM.setFileInputFiles', { nodeId: found.nodeId, files: paths });
  }

  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await waitFor(`document.documentElement.dataset.ready === "1"`);
  await evaluate(`Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise((_, reject) => setTimeout(() => reject(new Error('service worker did not install')), 8000))
  ])`);
  await chooseFiles('#file-input', files);
  await waitFor(`document.querySelector('#review') && !document.querySelector('#review').hidden`);
  const before = await evaluate(`document.querySelector('#review-list').textContent`);
  if (!before.includes('Before') || !before.includes('After')) throw new Error(`Review did not show sizes: ${before}`);
  await click('#save-review');
  await waitFor(`document.querySelectorAll('#grid .card').length === 4`);
  await waitFor(`[...document.querySelectorAll('#grid img')].every((img) => img.complete && img.naturalWidth > 0)`);
  await shot('screenshot_gallery_light.png');

  await click('#grid [data-open]');
  await waitFor(`!document.querySelector('#drawer').hidden`);
  const sizeText = await evaluate(`document.querySelector('#base64-size').textContent`);
  if (!sizeText.includes('Base64')) throw new Error(`Use panel missing Base64 size: ${sizeText}`);
  await shot('screenshot_use_panel.png');
  await click('#drawer-close');

  await evaluate(`(() => { const input = document.querySelector('#search'); input.value = 'sun-gate'; input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('#grid .card').length === 1`);
  await evaluate(`(() => { const input = document.querySelector('#search'); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('#grid .card').length === 4`);
  await click('#grid [data-star]');
  await click('[data-view="favourites"]');
  await waitFor(`document.querySelectorAll('#fav-grid .card').length === 1`);
  await click('[data-view="timeline"]');
  await waitFor(`document.querySelectorAll('#timeline .group').length >= 1`);
  await shot('screenshot_timeline.png');

  await click('[data-view="decoder"]');
  await evaluate(`document.querySelector('#decoder-input').value = ${JSON.stringify(dataUri)}`);
  await click('#decoder-preview');
  await waitFor(`document.querySelector('#decoder-img').naturalWidth > 0`);
  await shot('screenshot_decoder.png');

  await click('[data-view="gallery"]');
  await click('[data-theme-choice="dark"]');
  await click('[data-lang="ur"]');
  await waitFor(`document.documentElement.dataset.theme === "dark"`);
  await waitFor(`document.querySelector('h1').textContent === "Tasveerain"`);
  await evaluate(`document.querySelector('#toast').hidden = true`);
  await shot('screenshot_dark_roman.png');
  await click('[data-view="sync"]');
  await evaluate(`document.querySelector('#gh-push').scrollIntoView({ block: 'center' })`);
  await shot('screenshot_sync.png');

  await evaluate(`(() => {
    const format = document.querySelector('#format');
    format.value = 'original';
    format.dispatchEvent(new Event('change', { bubbles: true }));
    const edge = document.querySelector('#max-edge');
    edge.value = '0';
    edge.dispatchEvent(new Event('input', { bubbles: true }));
    const strip = document.querySelector('#strip');
    strip.checked = false;
    strip.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await chooseFiles('#file-input', [noiseFile]);
  await waitFor(`document.querySelector('#review') && !document.querySelector('#review').hidden`);
  await click('#save-review');
  await evaluate(`(() => { const input = document.querySelector('#search'); input.value = 'noise-sample'; input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('#grid .card').length === 1`);
  await click('#grid [data-open]');
  await waitFor(`document.querySelector('#large-warn') && document.querySelector('#large-warn').hidden === false`);
  await shot('screenshot_large_base64_warning.png');

  await mkdir('/opt/cursor/artifacts', { recursive: true });
  for (const item of artifacts) {
    await writeFile(path.join('/opt/cursor/artifacts', item.name), Buffer.from(item.data, 'base64'));
  }
  console.log(`UI checks passed. Screenshots: ${artifacts.map((item) => item.name).join(', ')}`);
  socket.close();
} catch (error) {
  console.error(chromeLog.slice(-2000));
  throw error;
} finally {
  chrome.kill();
  await new Promise((resolve) => {
    if (chrome.exitCode !== null || chrome.signalCode !== null) resolve();
    else {
      chrome.once('exit', resolve);
      setTimeout(resolve, 2000);
    }
  });
  await new Promise((resolve) => server.close(resolve));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  await rm(work, { recursive: true, force: true }).catch(() => {});
}
