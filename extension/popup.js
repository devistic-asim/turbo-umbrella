const DEFAULT_SERVER = "http://127.0.0.1:8787";
const nameInput = document.querySelector("#name");
const urlInput = document.querySelector("#url");
const descriptionInput = document.querySelector("#description");
const statusLine = document.querySelector("#status");
const serverInput = document.querySelector("#server");
const saveButton = document.querySelector("#save");

function serverBase() {
  return (serverInput.value || DEFAULT_SERVER).trim().replace(/\/$/, "");
}

async function loadTab() {
  const stored = await chrome.storage.local.get({ serverUrl: DEFAULT_SERVER });
  serverInput.value = stored.serverUrl || DEFAULT_SERVER;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !/^https?:/i.test(tab.url)) {
    statusLine.textContent = "Only http and https pages can be saved.";
    saveButton.disabled = true;
    urlInput.value = tab && tab.url ? tab.url : "";
    return;
  }
  urlInput.value = tab.url;
  nameInput.value = tab.title || "";
  try {
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const element = document.querySelector('meta[name="description"]')
          || document.querySelector('meta[property="og:description"]');
        return element ? element.content : "";
      },
    });
    descriptionInput.value = (injected && injected.result) || "";
  } catch {
    descriptionInput.value = "";
    statusLine.textContent = "The description could not be read from this page. You can type one.";
  }
}

async function rememberServer() {
  await chrome.storage.local.set({ serverUrl: serverBase() });
}

document.querySelector("#save-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await rememberServer();
  const now = new Date().toISOString();
  const item = {
    id: crypto.randomUUID(),
    name: nameInput.value.trim(),
    url: urlInput.value.trim(),
    description: descriptionInput.value.trim(),
    tags: [],
    folder: "",
    favourite: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  saveButton.disabled = true;
  try {
    const response = await fetch(`${serverBase()}/api/inbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item }),
    });
    if (!response.ok) throw new Error("rejected");
    statusLine.textContent = "Saved on this computer. Open Devistic Bookmarks and the link is filed within a few seconds.";
  } catch {
    const stored = await chrome.storage.local.get({ outbox: [] });
    const outbox = Array.isArray(stored.outbox) ? stored.outbox : [];
    outbox.push(item);
    await chrome.storage.local.set({ outbox });
    statusLine.textContent = "The local app is not running. The link stays in the extension until it is.";
  }
  saveButton.disabled = false;
});

document.querySelector("#open-app").addEventListener("click", async () => {
  await rememberServer();
  await chrome.tabs.create({ url: `${serverBase()}/` });
});

serverInput.addEventListener("change", () => { rememberServer(); });

loadTab().catch((error) => {
  statusLine.textContent = error.message || "This page could not be read.";
  saveButton.disabled = true;
});
