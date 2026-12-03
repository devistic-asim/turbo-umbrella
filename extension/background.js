import { createVault, sealPayload, unlockVault, unlockWithRecovery } from "./lib/crypto.js";
import { DEFAULT_EXTENSION_SETTINGS, normalizeExtensionSettings } from "./lib/extension-settings.js";
import { sameOrigin } from "./lib/origins.js";
import { isCommonPassword } from "./lib/passwords.js";
import { createItem, emptyPayload } from "./lib/vault.js";

const session = { dek: null, payload: null, envelope: null };
let pendingMemory = null;

async function settings() {
  const stored = await chrome.storage.local.get("settings");
  return normalizeExtensionSettings(stored.settings || DEFAULT_EXTENSION_SETTINGS);
}

async function saveSettings(next) {
  const normalized = normalizeExtensionSettings({ ...(await settings()), ...next });
  await chrome.storage.local.set({ settings: normalized });
  return normalized;
}

async function loadEnvelope() {
  if (session.envelope) return session.envelope;
  const stored = await chrome.storage.local.get("envelope");
  session.envelope = stored.envelope || null;
  return session.envelope;
}

function extensionPage(sender) {
  const url = sender?.url || "";
  return url.startsWith(chrome.runtime.getURL(""));
}

function pageOrigin(sender) {
  try {
    return new URL(sender.url || "").origin;
  } catch {
    return "";
  }
}

async function setPending(capture) {
  pendingMemory = capture;
  if (chrome.storage?.session) await chrome.storage.session.set({ pendingCapture: capture });
}

async function getPending() {
  if (chrome.storage?.session) {
    const stored = await chrome.storage.session.get("pendingCapture");
    if (stored.pendingCapture) return stored.pendingCapture;
  }
  return pendingMemory;
}

async function clearPending() {
  pendingMemory = null;
  if (chrome.storage?.session) await chrome.storage.session.remove("pendingCapture");
}

function lock() {
  session.dek = null;
  session.payload = null;
  chrome.alarms.clear("lock");
}

async function armLock() {
  await chrome.alarms.clear("lock");
  const prefs = await settings();
  if (session.dek && prefs.autoLockMinutes) chrome.alarms.create("lock", { delayInMinutes: prefs.autoLockMinutes });
}

async function persist() {
  session.envelope = await sealPayload(session.dek, session.payload, session.envelope);
  await chrome.storage.local.set({ envelope: session.envelope });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "lock") lock();
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status !== "complete" || !tab.url || !/^https?:/i.test(tab.url)) return;
  chrome.scripting.executeScript({
    target: { tabId, allFrames: false },
    files: ["lib/formdetect.js", "content.js"],
  }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handle(message || {}, sender || {}).then(sendResponse).catch((error) => {
    sendResponse({ ok: false, error: error?.code || "Something went wrong." });
  });
  return true;
});

async function handle(message, sender) {
  if (message.type === "get-status") {
    const prefs = await settings();
    const envelope = await loadEnvelope();
    return { ok: true, locked: !session.dek, hasVault: Boolean(envelope), ...prefs };
  }
  if (message.type === "set-settings") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const next = await saveSettings(message.settings || {});
    return { ok: true, settings: next };
  }
  if (message.type === "create-vault") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const password = String(message.password || "");
    if (password.length < 10) return { ok: false, error: "Use at least 10 characters." };
    if (isCommonPassword(password)) return { ok: false, error: "That master password is too common." };
    const payload = emptyPayload();
    payload.recoveryPendingAck = true;
    const made = await createVault(password, payload);
    session.dek = made.dek;
    session.payload = payload;
    session.envelope = made.envelope;
    await chrome.storage.local.set({ envelope: made.envelope });
    await armLock();
    return { ok: true, recoveryKey: made.recoveryKey };
  }
  if (message.type === "unlock" || message.type === "unlock-recovery") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const envelope = await loadEnvelope();
    if (!envelope) return { ok: false, error: "Create a vault first." };
    const opened = message.type === "unlock"
      ? await unlockVault(String(message.password || ""), envelope)
      : await unlockWithRecovery(String(message.recoveryKey || ""), envelope);
    session.dek = opened.dek;
    session.payload = opened.payload;
    session.envelope = opened.envelope;
    await armLock();
    return { ok: true };
  }
  if (message.type === "ack-recovery") {
    if (!session.dek) return { ok: false, error: "Unlock the vault first." };
    session.payload.recoveryPendingAck = false;
    await persist();
    return { ok: true };
  }
  if (message.type === "lock") {
    lock();
    return { ok: true };
  }
  if (message.type === "list-items") {
    if (!extensionPage(sender) || !session.dek) return { ok: false, error: "Unlock the vault first." };
    await armLock();
    return {
      ok: true,
      items: session.payload.items.filter((item) => !item.deletedAt).map((item) => ({
        id: item.id,
        type: item.type,
        name: item.name,
        username: item.fields?.username || "",
        url: item.fields?.url || "",
        password: item.fields?.password || "",
      })),
    };
  }
  if (message.type === "open-review") {
    const origin = pageOrigin(sender);
    if (!origin || origin === "null") return { ok: false, error: "No page origin." };
    const prefs = await settings();
    if (!prefs.offerToSave || prefs.excludedOrigins.includes(origin)) return { ok: false, error: "Saving is off for this site." };
    let url = origin + "/";
    try {
      const parsed = new URL(String(message.capture?.url || origin));
      if (parsed.origin === origin) {
        parsed.search = "";
        parsed.hash = "";
        parsed.username = "";
        parsed.password = "";
        url = parsed.toString();
      }
    } catch { /* keep the origin */ }
    await setPending({
      name: String(message.capture?.name || origin).slice(0, 200),
      url,
      username: String(message.capture?.username || "").slice(0, 500),
      password: String(message.capture?.password || ""),
      extraPassword: String(message.capture?.extraPassword || ""),
      createdAt: Date.now(),
    });
    await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
    return { ok: true };
  }
  if (message.type === "get-pending") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const pending = await getPending();
    if (!pending || Date.now() - pending.createdAt > 10 * 60 * 1000) return { ok: false, error: "Nothing is waiting for review." };
    return { ok: true, capture: pending };
  }
  if (message.type === "clear-pending") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    await clearPending();
    return { ok: true };
  }
  if (message.type === "save-login") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    if (!session.dek) return { ok: false, error: "Unlock the vault first." };
    const item = createItem({
      type: "login",
      name: message.item?.name,
      notes: message.item?.notes || "",
      fields: {
        username: message.item?.username || "",
        password: message.item?.password || "",
        url: message.item?.url || "",
      },
    });
    session.payload.items.push(item);
    session.payload.recoveryPendingAck = false;
    await persist();
    await clearPending();
    await armLock();
    return { ok: true, name: item.name };
  }
  if (message.type === "never-site") {
    const origin = pageOrigin(sender);
    if (!origin) return { ok: false };
    const prefs = await settings();
    if (!prefs.excludedOrigins.includes(origin)) {
      prefs.excludedOrigins.push(origin);
      await chrome.storage.local.set({ settings: prefs });
    }
    return { ok: true };
  }
  if (message.type === "remove-excluded") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const prefs = await settings();
    prefs.excludedOrigins = prefs.excludedOrigins.filter((origin) => origin !== message.origin);
    await chrome.storage.local.set({ settings: prefs });
    return { ok: true, settings: prefs };
  }
  if (message.type === "fill-matches") {
    const prefs = await settings();
    const origin = pageOrigin(sender);
    if (!prefs.autofill || !session.dek || !origin) return { ok: true, matches: [] };
    const matches = session.payload.items
      .filter((item) => !item.deletedAt && item.type === "login" && sameOrigin(item.fields?.url, origin))
      .map((item) => ({ id: item.id, name: item.name, username: item.fields?.username || "" }));
    return { ok: true, matches };
  }
  if (message.type === "fill-secret") {
    const prefs = await settings();
    const origin = pageOrigin(sender);
    if (!prefs.autofill || !session.dek || !origin) return { ok: false, error: "Autofill is off or the vault is locked." };
    const item = session.payload.items.find((entry) => entry.id === message.id && !entry.deletedAt);
    if (!item || !sameOrigin(item.fields?.url, origin)) return { ok: false, error: "No login matches this exact origin." };
    await armLock();
    return { ok: true, username: item.fields?.username || "", password: item.fields?.password || "" };
  }
  if (message.type === "export-envelope") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const envelope = await loadEnvelope();
    if (!envelope) return { ok: false, error: "No vault yet." };
    return { ok: true, json: JSON.stringify(envelope) };
  }
  if (message.type === "import-envelope") {
    if (!extensionPage(sender)) return { ok: false, error: "Not allowed." };
    const envelope = JSON.parse(String(message.json || ""));
    const opened = await unlockVault(String(message.password || ""), envelope);
    session.dek = opened.dek;
    session.payload = opened.payload;
    session.envelope = opened.envelope;
    await chrome.storage.local.set({ envelope: opened.envelope });
    await armLock();
    return { ok: true };
  }
  return { ok: false, error: "Unknown request." };
}
