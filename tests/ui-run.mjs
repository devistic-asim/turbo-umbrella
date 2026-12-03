/**
 * Headless Chrome pass. No npm packages: Chrome's DevTools socket plus Node's WebSocket.
 * Writes light, dark, and mobile screenshots.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, HOST } from "../server/local-server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env.ROZ_SHOTS || path.join(os.tmpdir(), "roz-shots");
fs.mkdirSync(outDir, { recursive: true });

function fail(message) {
  console.error(message);
  process.exitCode = 1;
  throw new Error(message);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      } else if (message.method) {
        for (const listener of this.listeners) listener(message);
      }
    });
  }

  send(method, params = {}, timeout = 8000) {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout ${method}`));
      }, timeout);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitEvent(method, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${method}`)), timeout);
      const listener = (message) => {
        if (message.method !== method) return;
        clearTimeout(timer);
        this.listeners = this.listeners.filter((item) => item !== listener);
        resolve(message.params);
      };
      this.listeners.push(listener);
    });
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    fail(result.exceptionDetails.text || JSON.stringify(result.exceptionDetails));
  }
  return result.result?.value;
}

async function waitFor(cdp, expression) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    if (await evaluate(cdp, expression)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  fail(`Timed out waiting for ${expression}`);
}

async function shot(cdp, name) {
  await evaluate(cdp, "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
  const picture = await cdp.send("Page.captureScreenshot", { format: "png" });
  const file = path.join(outDir, name);
  fs.writeFileSync(file, Buffer.from(picture.data, "base64"));
  console.log("screenshot", file);
  return file;
}

async function setViewport(cdp, width, height, mobile) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
}

const server = createServer(root);
await new Promise((resolve) => server.listen(0, HOST, resolve));
const { port } = server.address();
const pageUrl = `http://127.0.0.1:${port}/`;
const debugPort = 9333 + Math.floor(Math.random() * 1000);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "roz-chrome-"));
const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  "--window-size=1280,800",
  "about:blank",
], { stdio: "ignore" });

const problems = [];
try {
  let version;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (response.ok) { version = await response.json(); break; }
    } catch { /* chrome is still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!version) fail("Chrome did not open a debugging port.");

  let created;
  for (const method of ["PUT", "GET"]) {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(pageUrl)}`, { method });
    if (response.ok) { created = await response.json(); break; }
  }
  if (!created?.webSocketDebuggerUrl) fail("Chrome did not open a tab.");

  const ws = new WebSocket(created.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("socket failed")));
  });
  const cdp = new Cdp(ws);
  cdp.listeners.push((message) => {
    if (message.method === "Runtime.exceptionThrown") problems.push(message.params.exceptionDetails?.text || "exception");
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      problems.push(message.params.args?.map((item) => item.value || item.description).join(" "));
    }
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await setViewport(cdp, 1280, 800, false);
  const loaded = cdp.waitEvent("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: pageUrl });
  await loaded;
  await waitFor(cdp, "Boolean(document.getElementById('quick'))");

  const boot = await evaluate(cdp, `(() => ({
    theme: getComputedStyle(document.body).backgroundColor,
    csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.includes("script-src 'self'"),
    sw: "serviceWorker" in navigator
  }))()`);
  if (boot.theme !== "rgb(245, 249, 252)") fail(`Light background was ${boot.theme}`);
  if (!boot.csp) fail("CSP missing");

  await evaluate(cdp, `(() => {
    const input = document.getElementById("quick");
    input.value = "Pay rent every month on 1st";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  const preview = await evaluate(cdp, "document.getElementById('preview').textContent");
  if (!preview.includes("Pay rent") || !/month/i.test(preview)) fail(`Preview was: ${preview}`);

  async function add(phrase) {
    await evaluate(cdp, `(() => {
      const input = document.getElementById("quick");
      input.value = ${JSON.stringify(phrase)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("quick-form").requestSubmit();
      return true;
    })()`);
  }
  await add("Pay rent every month on 1st");
  await add("gym every mon, wed");
  await add("pani har roz");
  await add("Buy milk today !high #home");

  await evaluate(cdp, `document.querySelector('#nav [data-view="all"]').click()`);
  const allText = await evaluate(cdp, "document.getElementById('list').innerText");
  for (const title of ["Pay rent", "gym", "pani", "Buy milk"]) {
    if (!allText.includes(title)) fail(`All view missing ${title}\n${allText}`);
  }
  if (await evaluate(cdp, "document.querySelector('#list img')")) fail("Task markup became an element");

  await evaluate(cdp, `document.querySelector('#nav [data-view="today"]').click()`);
  const todayText = await evaluate(cdp, "document.getElementById('list').innerText");
  if (!todayText.includes("pani") || !todayText.includes("Buy milk")) fail(`Today view: ${todayText}`);
  if (todayText.includes("Pay rent")) fail("Future rent showed up in Today");

  await evaluate(cdp, `document.querySelector('#nav [data-view="upcoming"]').click()`);
  const upcoming = await evaluate(cdp, "document.getElementById('list').innerText");
  if (!upcoming.includes("Pay rent") || !upcoming.includes("gym")) fail(`Upcoming view: ${upcoming}`);

  await evaluate(cdp, `document.querySelector('#nav [data-view="all"]').click()`);
  const before = await evaluate(cdp, "[...document.querySelectorAll('#list h3')].map((node) => node.textContent).join('|')");
  await evaluate(cdp, `document.querySelector("#list .row h3").click()`);
  const detailTitle = await evaluate(cdp, "document.querySelector('#detail-form [name=title]')?.value || ''");
  if (!detailTitle) fail("Detail panel did not open");
  const policy = await evaluate(cdp, "getComputedStyle(document.querySelector('.policy-field')).display");
  if (policy !== "none") fail(`A one-off task showed the short-month control (${policy})`);
  await evaluate(cdp, `document.querySelector("[data-close-detail]").click()`);

  await evaluate(cdp, `(() => {
    const row = document.querySelector("#list .row");
    row.querySelector(".check").focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
    return true;
  })()`);
  const after = await evaluate(cdp, "[...document.querySelectorAll('#list h3')].map((node) => node.textContent).join('|')");
  if (after === before) fail(`Reorder did not move a row: ${before}`);

  await evaluate(cdp, `document.querySelector("#list .check").click()`);
  const donePressed = await evaluate(cdp, "document.querySelector('#list .check[aria-pressed=\"true\"]') != null || document.getElementById('toast').hidden === false");
  if (!donePressed) fail("Complete did not mark a task or show undo");
  await evaluate(cdp, `document.querySelector("[data-undo]").click()`);

  await evaluate(cdp, `(() => {
    const search = document.getElementById("search");
    search.value = "gym";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    return document.getElementById("list").innerText;
  })()`);
  const searched = await evaluate(cdp, "document.getElementById('list').innerText");
  if (!searched.includes("gym") || searched.includes("Pay rent")) fail(`Search failed: ${searched}`);
  await evaluate(cdp, `(() => { const search = document.getElementById("search"); search.value = ""; search.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);

  await evaluate(cdp, `document.querySelector('#nav [data-view="all"]').click()`);
  const lightButton = await evaluate(cdp, "getComputedStyle(document.querySelector('#quick-add')).backgroundColor");
  if (lightButton !== "rgb(32, 182, 131)") fail(`Add button color was ${lightButton}`);
  await shot(cdp, "roz_light_desktop.png");

  await evaluate(cdp, `document.querySelector("[data-close-detail]")?.click()`);
  await evaluate(cdp, `document.getElementById("theme-btn").click(); document.getElementById("theme-btn").click();`);
  const dark = await evaluate(cdp, "document.documentElement.dataset.theme");
  if (dark !== "dark") fail(`Theme cycle landed on ${dark}`);
  const darkBg = await evaluate(cdp, "getComputedStyle(document.body).backgroundColor");
  if (darkBg !== "rgb(30, 41, 59)") fail(`Dark background was ${darkBg}`);
  await shot(cdp, "roz_dark_desktop.png");

  await evaluate(cdp, `document.getElementById("theme-btn").click(); document.getElementById("theme-btn").click();`);
  await evaluate(cdp, `document.querySelector("[data-close-detail]")?.click()`);
  await setViewport(cdp, 390, 844, true);
  await evaluate(cdp, "new Promise((resolve) => requestAnimationFrame(resolve))");
  const layout = await evaluate(cdp, `(() => ({
    rail: getComputedStyle(document.querySelector(".rail")).display,
    tabs: getComputedStyle(document.querySelector(".tabbar")).display,
    theme: document.documentElement.dataset.theme
  }))()`);
  if (layout.rail !== "none") fail(`Mobile rail display ${layout.rail}`);
  if (layout.tabs !== "flex") fail(`Mobile tab bar display ${layout.tabs}`);
  if (layout.theme !== "light") fail(`Mobile theme ${layout.theme}`);
  await evaluate(cdp, `document.querySelector('#tabbar [data-view="today"]').click()`);
  await shot(cdp, "roz_light_mobile.png");

  const stored = await evaluate(cdp, `new Promise((resolve) => {
    const request = indexedDB.open("roz");
    request.onsuccess = () => {
      const tx = request.result.transaction("kv", "readonly");
      const get = tx.objectStore("kv").get("doc");
      get.onsuccess = () => resolve(JSON.stringify({ format: get.result && get.result.format, count: get.result && get.result.tasks.length }));
    };
    request.onerror = () => resolve("error");
  })`);
  if (!stored.includes("roz-todo")) fail(`IndexedDB doc missing: ${stored}`);

  if (problems.length) fail(`Page errors:\n${problems.join("\n")}`);
  console.log("ui ok");
  ws.close();
} finally {
  chrome.kill("SIGKILL");
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(profile, { recursive: true, force: true });
}

if (process.exitCode) process.exit(process.exitCode);
