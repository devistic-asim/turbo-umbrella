import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

export async function launchChrome(extraArgs = []) {
  const profile = mkdtempSync(`${tmpdir()}/vault-chrome-`);
  const chrome = spawn("google-chrome", [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-sync",
    "--password-store=basic",
    "--use-mock-keychain",
    "--window-size=1280,900",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    ...extraArgs,
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  const started = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(stderr || "Chrome did not open a debugging port")), 20000);
    chrome.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[A-Za-z0-9-]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    chrome.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited ${code}: ${stderr.slice(-2000)}`));
    });
  });
  const browserUrl = started;
  const port = Number(new URL(browserUrl).port);
  return {
    port,
    browserUrl,
    profile,
    async close() {
      chrome.kill("SIGKILL");
      await delay(200);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

export function attach(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const waiters = [];
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () => reject(new Error("DevTools socket failed")));
  });
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    } else if (message.method) {
      for (let index = waiters.length - 1; index >= 0; index -= 1) {
        if (waiters[index].method === message.method) {
          const waiter = waiters.splice(index, 1)[0];
          waiter.resolve(message.params);
        }
      }
    }
  });
  return {
    ready,
    send(method, params = {}) {
      const msgId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(msgId, { resolve, reject });
        ws.send(JSON.stringify({ id: msgId, method, params }));
      });
    },
    close() { ws.close(); },
  };
}

export async function attachTarget(target) {
  const page = attach(target.webSocketDebuggerUrl);
  await page.ready;
  await page.send("Page.enable").catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  return page;
}

export async function openPage(port, url) {
  let response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  if (!response.ok) response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`);
  if (!response.ok) throw new Error(`Could not open a tab (${response.status})`);
  const target = await response.json();
  const page = attach(target.webSocketDebuggerUrl);
  await page.ready;
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  return page;
}

export async function evaluate(page, expression) {
  const result = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || JSON.stringify(result.exceptionDetails));
  }
  return result.result?.value;
}

export async function waitFor(page, testId, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const found = await evaluate(page, `Boolean(document.querySelector(${JSON.stringify(`[data-testid="${testId}"]`)}))`);
    if (found) return;
    await delay(150);
  }
  const text = await evaluate(page, "document.body ? document.body.innerText.slice(0, 800) : 'no body'");
  throw new Error(`Timed out waiting for ${testId}. Page: ${text}`);
}

export function setInput(testId, value) {
  const selector = JSON.stringify(`[data-testid="${testId}"]`);
  const json = JSON.stringify(value);
  return `(() => {
    const el = document.querySelector(${selector});
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, ${json});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`;
}

export async function click(page, testId) {
  const ok = await evaluate(page, `(() => { const el = document.querySelector(${JSON.stringify(`[data-testid="${testId}"]`)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`Could not click ${testId}`);
}

export async function screenshot(page, file) {
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(file, Buffer.from(shot.data, "base64"));
}
