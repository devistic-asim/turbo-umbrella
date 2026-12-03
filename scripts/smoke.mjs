/**
 * Headless check of the page, then the unpacked extension in a real Chrome window
 * (Xvfb when there is no display). Not part of `npm test`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startServer } from "../server/local-server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shotDir = process.env.SHOT_DIR || "/tmp/bookmarks-shots";
const artifactDir = "/opt/cursor/artifacts";
fs.mkdirSync(shotDir, { recursive: true });

async function loadPuppeteer() {
  const candidates = ["puppeteer-core"];
  if (process.env.PUPPETEER_CORE) candidates.unshift(process.env.PUPPETEER_CORE);
  candidates.push("/tmp/pw/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js");
  for (const candidate of candidates) {
    try {
      const href = candidate.startsWith("/") ? pathToFileURL(candidate).href : candidate;
      const loaded = await import(href);
      const api = loaded.default && loaded.default.launch ? loaded.default : loaded;
      if (typeof api.launch === "function") return api;
    } catch {
      /* try the next location */
    }
  }
  throw new Error("Install puppeteer-core to run this smoke test. It is not required to use the app.");
}

const puppeteer = await loadPuppeteer();
const chrome = process.env.CHROME || "/usr/bin/google-chrome";
const extensionChrome = process.env.EXTENSION_CHROME
  || (fs.existsSync("/tmp/chrome-linux64/chrome") ? "/tmp/chrome-linux64/chrome" : chrome);

function saveShot(name, buffer) {
  const file = path.join(shotDir, name);
  fs.writeFileSync(file, buffer);
  if (fs.existsSync(artifactDir)) fs.copyFileSync(file, path.join(artifactDir, name));
  console.log("screenshot", file);
}

async function startDisplay() {
  if (process.env.DISPLAY) return null;
  const display = ":95";
  const child = spawn("Xvfb", [display, "-screen", "0", "1400x900x24"], { stdio: "ignore" });
  await new Promise((resolve, reject) => {
    child.once("error", reject);
    setTimeout(resolve, 400);
  });
  process.env.DISPLAY = display;
  return child;
}

const errors = [];

async function watch(page) {
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
}

async function appFlow(base) {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  try {
    const page = await browser.newPage();
    await watch(page);
    await page.setViewport({ width: 1280, height: 860 });
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#list");
    await page.click("[data-action=samples]");
    await page.waitForSelector("article.card h2");
    const titles = await page.$$eval("article.card h2", (nodes) => nodes.map((node) => node.textContent));
    if (!titles.includes("MDN Web Docs")) throw new Error(`examples missing: ${titles.join(", ")}`);
    await page.screenshot({ path: path.join(shotDir, "list-light.png") });
    saveShot("list-light.png", fs.readFileSync(path.join(shotDir, "list-light.png")));

    await page.click("#new-bookmark");
    await page.waitForSelector("#field-url", { visible: true });
    await page.type("#field-name", "Smoke one");
    await page.type("#field-url", "https://example.com/smoke-one");
    await page.type("#field-description", "Saved from the smoke test.");
    await page.type("#field-tags", "smoke, test");
    await page.type("#field-folder", "Checks");
    await page.screenshot({ path: path.join(shotDir, "editor.png") });
    saveShot("editor.png", fs.readFileSync(path.join(shotDir, "editor.png")));
    await page.click("#save-bookmark");
    await page.waitForFunction(() => !document.querySelector("#editor").open);
    await page.waitForFunction(() => [...document.querySelectorAll("article.card h2")].some((node) => node.textContent === "Smoke one"));

    await page.click("#new-bookmark");
    await page.waitForSelector("#field-url", { visible: true });
    await page.type("#field-name", "Smoke one with a longer name");
    await page.type("#field-url", "https://example.com/smoke-one/");
    await page.type("#field-description", "Second note");
    await page.click("#save-bookmark");
    await page.waitForSelector("#merge", { visible: true });
    await page.click("#merge-into");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Merged"));
    const smokeCards = await page.$$eval("article.card", (nodes) => nodes.filter((node) => node.textContent.includes("example.com/smoke-one")).length);
    if (smokeCards !== 1) throw new Error(`expected one merged card, saw ${smokeCards}`);

    await page.click("#q");
    await page.type("#q", "MDN");
    await page.waitForFunction(() => document.querySelectorAll("article.card").length === 1);
    await page.evaluate(() => {
      const search = document.querySelector("#q");
      search.value = "";
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitForFunction(() => document.querySelectorAll("article.card").length > 1);

    await page.click('[data-choice="dark"]');
    await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "dark");
    await page.screenshot({ path: path.join(shotDir, "list-dark.png") });
    saveShot("list-dark.png", fs.readFileSync(path.join(shotDir, "list-dark.png")));
    await page.click('[data-choice="light"]');

    const netscape = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p><DT><H3>Imported</H3><DL><p>
<DT><A HREF="https://example.com/imported" ADD_DATE="1700000000" TAGS="imported">Imported link</A>
<DD>From a Netscape file
</DL><p></DL>`;
    const file = path.join(os.tmpdir(), "smoke-bookmarks.html");
    fs.writeFileSync(file, netscape);
    const transfer = await page.$("[data-action=open-transfer]");
    await transfer.click();
    await page.waitForSelector("#import-file", { visible: true });
    const input = await page.$("#import-file");
    await input.uploadFile(file);
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Added"));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => [...document.querySelectorAll("article.card h2")].some((node) => node.textContent === "Imported link"));

    await page.click("[data-action=open-sync]");
    await page.waitForSelector("#sync-title", { visible: true });
    await page.screenshot({ path: path.join(shotDir, "sync.png") });
    saveShot("sync.png", fs.readFileSync(path.join(shotDir, "sync.png")));
    await page.keyboard.press("Escape");

    await page.setViewport({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(shotDir, "list-mobile.png"), fullPage: true });
    saveShot("list-mobile.png", fs.readFileSync(path.join(shotDir, "list-mobile.png")));
  } finally {
    await browser.close();
  }
}

async function extensionFlow(base) {
  const display = await startDisplay();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "bookmarks-chrome-"));
  const extension = path.join(root, "extension");
  const browser = await puppeteer.launch({
    executablePath: extensionChrome,
    headless: false,
    userDataDir: userData,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-features=DisableLoadExtensionCommandLineSwitch",
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  });
  try {
    const targets = browser.targets().map((target) => `${target.type()} ${target.url()}`);
    console.log("chrome targets", targets.join(" | ") || "(none)");
    const worker = await browser.waitForTarget((target) => target.url().startsWith("chrome-extension://"), { timeout: 15000 });
    const extensionId = new URL(worker.url()).host;
    const workerPage = await worker.worker();
    const port = new URL(base).port;
    await workerPage.evaluate((serverUrl) => chrome.storage.local.set({ serverUrl }), base.replace(/\/$/, ""));
    const sample = await browser.newPage();
    await sample.goto(`${base}tests/fixtures/sample-page.html`, { waitUntil: "domcontentloaded" });
    await sample.bringToFront();
    let opened = false;
    try {
      opened = await workerPage.evaluate(async () => {
        if (!chrome.action || !chrome.action.openPopup) return false;
        await chrome.action.openPopup();
        return true;
      });
    } catch (error) {
      console.log("openPopup failed", error.message);
    }
    let popup = null;
    if (opened) {
      const target = await browser.waitForTarget((item) => item.url().includes("popup.html"), { timeout: 8000 }).catch(() => null);
      if (target) popup = await target.asPage();
    }
    if (!popup) {
      popup = await browser.newPage();
      await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: "domcontentloaded" });
    }
    await popup.waitForSelector("#name");
    await popup.screenshot({ path: path.join(shotDir, "extension-popup.png") });
    saveShot("extension-popup.png", fs.readFileSync(path.join(shotDir, "extension-popup.png")));
    const urlValue = await popup.$eval("#url", (node) => node.value);
    const nameValue = await popup.$eval("#name", (node) => node.value);
    const descriptionValue = await popup.$eval("#description", (node) => node.value);
    console.log("popup fields", { urlValue, nameValue, descriptionValue });
    if (!urlValue.startsWith("http")) {
      throw new Error(`popup did not read an http page: ${urlValue || "(empty)"} / ${nameValue}`);
    }
    if (!nameValue.includes("Sample page")) throw new Error(`popup name was ${nameValue}`);
    if (!descriptionValue.includes("local page")) throw new Error(`popup description was ${descriptionValue}`);
    await popup.$eval("#name", (node) => {
      node.value = "Saved from the extension";
    });
    await popup.click("#save");
    await popup.waitForFunction(() => /Saved on this computer|held in the extension/.test(document.querySelector("#status").textContent));
    const status = await popup.$eval("#status", (node) => node.textContent);
    if (!status.includes("Saved on this computer")) throw new Error(status);
    await popup.screenshot({ path: path.join(shotDir, "extension-saved.png") });
    saveShot("extension-saved.png", fs.readFileSync(path.join(shotDir, "extension-saved.png")));

    const app = await browser.newPage();
    await app.goto(base, { waitUntil: "domcontentloaded" });
    await app.waitForFunction(() => [...document.querySelectorAll("article.card h2")].some((node) => node.textContent.includes("Saved from the extension")), { timeout: 8000 });
    await app.screenshot({ path: path.join(shotDir, "extension-in-app.png") });
    saveShot("extension-in-app.png", fs.readFileSync(path.join(shotDir, "extension-in-app.png")));
    console.log("extension id", extensionId, "port", port);
  } finally {
    await browser.close();
    if (display) display.kill();
  }
}

const inbox = path.join(os.tmpdir(), `bookmarks-inbox-${process.pid}.json`);
const library = path.join(os.tmpdir(), `bookmarks-library-${process.pid}.json`);
const started = await startServer({ port: 0, inboxFile: inbox, libraryFile: library });
const base = `http://127.0.0.1:${started.port}/`;
console.log("serving", base);
try {
  await appFlow(base);
  await extensionFlow(base);
  const noisy = errors.filter((line) => !/favicon|Failed to load resource/i.test(line));
  if (noisy.length) {
    console.error(noisy.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("smoke ok");
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => started.server.close(resolve));
}
if (process.exitCode) process.exit(process.exitCode);
