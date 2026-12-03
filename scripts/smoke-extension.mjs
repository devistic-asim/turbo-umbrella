import path from "node:path";
import { mkdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { startServer } from "../server/local-server.mjs";
import { attach, attachTarget, click, evaluate, launchChrome, openPage, screenshot, setInput, waitFor } from "../test/cdp.mjs";

const password = "Vault-Test-Password-9f3a";
const shots = "docs/screenshots";
mkdirSync(shots, { recursive: true });
const server = await startServer({ port: 0 });
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await launchChrome();
let failed = false;

async function targets() {
  return fetch(`http://127.0.0.1:${browser.port}/json/list`).then((response) => response.json());
}

async function waitTarget(match, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const found = (await targets()).find(match);
    if (found?.webSocketDebuggerUrl) return found;
    await delay(200);
  }
  throw new Error(`Missing target. Open: ${(await targets()).map((target) => target.url).join(", ")}`);
}

function setById(id, value) {
  const selector = JSON.stringify(`#${id}`);
  const json = JSON.stringify(value);
  return `(() => {
    const el = document.querySelector(${selector});
    if (!el) return false;
    const proto = HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${json});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`;
}

try {
  const browserCdp = attach(browser.browserUrl);
  await browserCdp.ready;
  const loaded = await browserCdp.send("Extensions.loadUnpacked", { path: path.resolve("extension") });
  if (!loaded.id) throw new Error("Extension did not load");
  const extensionId = loaded.id;

  const optionsTarget = await (await fetch(`http://127.0.0.1:${browser.port}/json/new?${encodeURIComponent(`chrome-extension://${extensionId}/options.html`)}`, { method: "PUT" })).json();
  const options = await attachTarget(optionsTarget);
  await waitFor(options, "setup-password");
  await evaluate(options, setInput("setup-password", password));
  await evaluate(options, setInput("setup-confirm", password));
  await click(options, "setup-create");
  await waitFor(options, "recovery-key", 30000);
  await click(options, "recovery-ack");
  await click(options, "recovery-continue");
  await waitFor(options, "lock-button");
  await click(options, "lock-button");
  await waitFor(options, "unlock-password");

  const login = await openPage(browser.port, `${base}/test-pages/login.html`);
  const loginReady = Date.now();
  while (Date.now() - loginReady < 10000) {
    if (await evaluate(login, `Boolean(document.querySelector("#login-user"))`)) break;
    await delay(150);
  }
  await evaluate(login, setById("login-user", "ada@example.com"));
  await evaluate(login, setById("login-pass", "example-password"));
  await evaluate(login, `document.querySelector("#login-submit").click()`);
  await delay(1200);
  const promptedWhileOff = await evaluate(login, `Boolean(document.querySelector("[data-devistic-prompt]"))`);
  if (promptedWhileOff) throw new Error("The save prompt appeared while Offer to save logins was off");

  await click(options, "offer-save");
  let offerOn = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    offerOn = await evaluate(options, `chrome.runtime.sendMessage({ type: "get-status" }).then((status) => status.offerToSave === true)`);
    if (offerOn) break;
    await delay(200);
  }
  if (!offerOn) throw new Error("Offer to save did not persist");
  await login.send("Page.reload", { ignoreCache: true });
  const reloaded = Date.now();
  while (Date.now() - reloaded < 10000) {
    const ready = await evaluate(login, `document.readyState === "complete" && Boolean(document.querySelector("#login-user"))`);
    if (ready) break;
    await delay(150);
  }
  if (!await evaluate(login, setById("login-user", "ada@example.com"))) throw new Error("Could not fill the login after reload");
  if (!await evaluate(login, setById("login-pass", "example-password"))) throw new Error("Could not fill the password after reload");
  await evaluate(login, `document.querySelector("#login-submit").click()`);
  const promptStart = Date.now();
  let prompt = false;
  while (Date.now() - promptStart < 8000) {
    prompt = await evaluate(login, `Boolean(document.querySelector("[data-devistic-prompt]"))`);
    if (prompt) break;
    await delay(200);
  }
  if (!prompt) {
    const text = await evaluate(login, "document.body.innerText.slice(0, 500)");
    throw new Error(`Save prompt did not appear. Page: ${text}`);
  }
  const promptText = await evaluate(login, `document.querySelector("[data-devistic-prompt]").shadowRoot.textContent`);
  if (!promptText.includes("Save to vault?") || !promptText.includes("Review") || !promptText.includes("Not now") || !promptText.includes("Never for this site")) {
    throw new Error(`Prompt text was ${promptText}`);
  }
  await screenshot(login, `${shots}/07-save-prompt.png`);
  await evaluate(login, `document.querySelector("[data-devistic-prompt]").shadowRoot.querySelector("[data-action=later]").click()`);
  await delay(300);
  const stillThere = await evaluate(login, `Boolean(document.querySelector("[data-devistic-prompt]"))`);
  if (stillThere) throw new Error("Not now left the prompt open");

  await evaluate(options, setInput("unlock-password", password));
  await click(options, "unlock-submit");
  await delay(1500);
  const itemsAfterDismiss = await evaluate(options, `document.body.innerText`);
  if (itemsAfterDismiss.includes("Example Mail") || itemsAfterDismiss.includes("ada@example.com")) {
    throw new Error("Not now saved a login");
  }
  if (!/No items yet/.test(itemsAfterDismiss)) throw new Error(`Expected an empty vault after Not now. Saw: ${itemsAfterDismiss.slice(0, 400)}`);
  await click(options, "lock-button");
  await waitFor(options, "unlock-password");

  await evaluate(login, setById("login-pass", "example-password"));
  await evaluate(login, `document.querySelector("#login-submit").click()`);
  const again = Date.now();
  while (Date.now() - again < 8000) {
    if (await evaluate(login, `Boolean(document.querySelector("[data-devistic-prompt]"))`)) break;
    await delay(200);
  }
  await evaluate(login, `document.querySelector("[data-devistic-prompt]").shadowRoot.querySelector("[data-action=review]").click()`);
  const reviewTarget = await waitTarget((target) => target.url?.includes(`chrome-extension://${extensionId}/review.html`));
  const review = await attachTarget(reviewTarget);
  await waitFor(review, "unlock-password", 15000);
  await screenshot(review, `${shots}/08-review-locked.png`);
  await evaluate(review, setInput("unlock-password", password));
  await click(review, "unlock-submit");
  await waitFor(review, "review-name", 30000);
  const capturedPassword = await evaluate(review, `document.querySelector("[data-testid=review-password]").value`);
  const capturedUser = await evaluate(review, `document.querySelector("[data-testid=review-username]").value`);
  if (capturedPassword !== "example-password" || capturedUser !== "ada@example.com") {
    throw new Error(`Review was not prefilled. user=${capturedUser} password=${capturedPassword}`);
  }
  await evaluate(review, setInput("review-name", "Example Mail"));
  await evaluate(review, setInput("review-notes", "Saved after review"));
  await screenshot(review, `${shots}/08-review.png`);
  await click(review, "review-save");
  await waitFor(review, "save-success");
  const success = await evaluate(review, `document.querySelector("[data-testid=save-success]").textContent`);
  if (!/Example Mail/.test(success)) throw new Error(success);
  await screenshot(review, `${shots}/09-saved.png`);
  await click(review, "lock-button");
  await delay(500);
  const popupTarget = await waitTarget((target) => target.url?.endsWith("/popup.html"));
  const popup = await attachTarget(popupTarget);
  await waitFor(popup, "unlock-password");
  await evaluate(popup, setInput("unlock-password", password));
  await click(popup, "unlock-submit");
  await waitFor(popup, "vault-item", 30000);
  const savedName = await evaluate(popup, `document.querySelector("[data-testid=vault-item]").dataset.name`);
  if (savedName !== "Example Mail") throw new Error(`Saved item was ${savedName}`);
  await screenshot(popup, `${shots}/10-popup-item.png`);

  await evaluate(login, `document.querySelector("#card-number").value = "4242424242424242"`);
  await evaluate(login, `document.querySelector("#card-cvc").value = "123"`);
  await evaluate(login, `document.querySelector("#pay-submit").click()`);
  await delay(1000);
  const paymentPrompt = await evaluate(login, `Boolean(document.querySelector("[data-devistic-prompt]"))`);
  if (paymentPrompt) throw new Error("A payment form produced a save prompt");

  console.log(`Extension smoke passed (${extensionId})`);
  browserCdp.close();
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
if (failed) process.exit(1);
