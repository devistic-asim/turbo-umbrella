import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4187;
const debugPort = 9333;
const profile = '/tmp/devistic-contacts-chrome';
const shots = '/opt/cursor/artifacts';
const chrome = process.env.CHROME || 'google-chrome';

mkdirSync(shots, { recursive: true });
rmSync(profile, { recursive: true, force: true });

const server = spawn(process.execPath, ['server/local-server.mjs'], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (chunk) => { serverLog += chunk; });
server.stderr.on('data', (chunk) => { serverLog += chunk; });

const chromeProc = spawn(chrome, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeLog = '';
chromeProc.stderr.on('data', (chunk) => { chromeLog += chunk; });
chromeProc.stdout.on('data', (chunk) => { chromeLog += chunk; });

const failures = [];
function fail(message) {
  failures.push(message);
  console.error(message);
}

try {
  await waitFor(() => serverLog.includes(`http://127.0.0.1:${port}/`), 'server');
  const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
  const page = targets.find((target) => target.type === 'page');
  if (!page?.webSocketDebuggerUrl) throw new Error('Chrome did not open a page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('Chrome debugger did not connect')), { once: true });
  });
  const pending = new Map();
  const consoleErrors = [];
  let msgId = 0;
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description).join(' '));
    }
    if (message.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(message.params.exceptionDetails.text + ' ' + (message.params.exceptionDetails.exception?.description || ''));
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const loaded = new Promise((resolve) => {
    const onMessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.method === 'Page.loadEventFired') {
        ws.removeEventListener('message', onMessage);
        resolve();
      }
    };
    ws.addEventListener('message', onMessage);
  });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await loaded;
  await waitForText(send, 'No contacts yet');
  await send('Runtime.evaluate', { expression: "document.getElementById('load-examples').click()" });
  await waitForText(send, 'Aisha Khan');
  await click(send, '#theme-light');
  await click(send, "[data-open='11111111-1111-4111-8111-111111111111']");
  await waitForText(send, 'Product lead');
  await click(send, '#edit-contact');
  await waitForSelector(send, '#photo-file');
  const doc = await send('DOM.getDocument');
  const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#photo-file' });
  await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [path.join(root, 'tests/fixtures/example-avatar.png')] });
  await waitForSelector(send, '#photo-file');
  await new Promise((resolve) => setTimeout(resolve, 400));
  await click(send, '#save-contact');
  await waitForText(send, 'Saved');
  const detail = await text(send, '#detail');
  if (!detail.includes('Aisha Khan')) fail('Detail did not show Aisha Khan');
  if (!detail.includes('0300 5550101') && !detail.includes('+92 300 555 0101')) fail(`Phone was not shown: ${detail.slice(0, 400)}`);
  if (!detail.includes('WhatsApp')) fail('WhatsApp link missing');
  if (!detail.includes('Call')) fail('Call link missing');
  if (!/Birthday in \d+ day/.test(detail) && !detail.includes('Birthday')) fail('Birthday reminder missing');
  await shot(send, path.join(shots, 'contacts_light_desktop.png'));

  await click(send, '#theme-dark');
  await waitFor(async () => (await evalValue(send, "document.documentElement.dataset.theme")) === 'dark', 'dark theme');
  await shot(send, path.join(shots, 'contacts_dark_desktop.png'));

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await click(send, '#back-to-list');
  await waitFor(async () => (await evalValue(send, "document.body.classList.contains('show-detail')")) === false, 'mobile list');
  await click(send, '#theme-light');
  await shot(send, path.join(shots, 'contacts_mobile_light.png'));

  await evalValue(send, "document.getElementById('search').value = '555 0101'; document.getElementById('search').dispatchEvent(new Event('input', { bubbles: true })); 'ok'");
  const searched = await text(send, '#contact-list');
  if (!searched.includes('Aisha Khan')) fail(`Search missed Aisha: ${searched}`);
  if (searched.includes('Bilal')) fail('Search should not list Bilal');

  await evalValue(send, "document.getElementById('search').value = ''; document.getElementById('search').dispatchEvent(new Event('input', { bubbles: true })); 'ok'");
  await click(send, '#filters-toggle');
  await click(send, '#filter-due');
  const due = await text(send, '#contact-list');
  if (!due.includes('Aisha Khan')) fail(`Due this week missed Aisha: ${due.slice(0, 300)}`);
  if (!due.includes('Hira Noor')) fail('Daily cadence was not due this week');

  await click(send, '#filter-duplicates');
  const dupes = await text(send, '#duplicate-list');
  if (!dupes.includes('Same phone')) fail(`Duplicate phone group missing: ${dupes.slice(0, 400)}`);
  if (!dupes.includes('Same email')) fail('Duplicate email group missing');

  const icon = await fetch(`http://127.0.0.1:${port}/assets/icons/icon-192.png`);
  if (!icon.ok || !icon.headers.get('content-type')?.includes('png')) fail('Icon was not served as PNG');
  const manifest = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
  if (!manifest.ok) fail('Manifest was not served');
  const blocked = await fetch(`http://127.0.0.1:${port}/../etc/passwd`);
  if (blocked.status !== 400 && blocked.status !== 404) fail(`Path traversal status ${blocked.status}`);

  if (consoleErrors.length) fail(`Console errors:\n${consoleErrors.join('\n')}`);
  ws.close();
} catch (error) {
  fail(error.stack || error.message);
} finally {
  server.kill();
  chromeProc.kill();
}

if (failures.length) {
  console.error(serverLog.slice(-2000));
  console.error(chromeLog.slice(-2000));
  process.exit(1);
}
console.log('UI smoke passed');

async function waitFor(check, label) {
  for (let i = 0; i < 50; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function waitForJson(url) {
  let last = '';
  for (let i = 0; i < 50; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
      last = `${response.status}`;
    } catch (error) {
      last = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}: ${last}`);
}

async function evalValue(send, expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails;
    throw new Error(detail.exception?.description || detail.text || 'page error');
  }
  return result.result?.value;
}

async function text(send, selector) {
  return evalValue(send, `document.querySelector(${JSON.stringify(selector)})?.innerText || ''`);
}

async function waitForText(send, needle) {
  await waitFor(async () => (await evalValue(send, 'document.body.innerText')).includes(needle), needle);
}

async function waitForSelector(send, selector) {
  await waitFor(async () => Boolean(await evalValue(send, `Boolean(document.querySelector(${JSON.stringify(selector)}))`)), selector);
}

async function click(send, selector) {
  const clicked = await evalValue(send, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!clicked) throw new Error(`Could not click ${selector}`);
}

async function shot(send, file) {
  const result = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(file, Buffer.from(result.data, 'base64'));
  console.log(file);
}
