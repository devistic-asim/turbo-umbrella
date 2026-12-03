const DEFAULT_SERVER = "http://127.0.0.1:8787";

async function flushOutbox() {
  const stored = await chrome.storage.local.get({ outbox: [], serverUrl: DEFAULT_SERVER });
  const outbox = Array.isArray(stored.outbox) ? stored.outbox : [];
  if (!outbox.length) return { remaining: 0 };
  const base = String(stored.serverUrl || DEFAULT_SERVER).replace(/\/$/, "");
  const remain = [];
  for (const item of outbox) {
    try {
      const response = await fetch(`${base}/api/inbox`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item }),
      });
      if (!response.ok) remain.push(item);
    } catch {
      remain.push(item);
    }
  }
  await chrome.storage.local.set({ outbox: remain });
  return { remaining: remain.length };
}

chrome.runtime.onStartup.addListener(() => { flushOutbox(); });
chrome.runtime.onInstalled.addListener(() => { flushOutbox(); });
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "flush") return false;
  flushOutbox().then(sendResponse);
  return true;
});
