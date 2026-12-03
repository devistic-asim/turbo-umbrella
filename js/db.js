/** IndexedDB key-value store for the library and settings. Data stays on this device. */

import { emptyLibrary } from "./model.js";

const DB_NAME = "devistic-bookmarks";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finish(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readKey(key) {
  const db = await openDb();
  try {
    return await finish(db.transaction("kv", "readonly").objectStore("kv").get(key));
  } finally {
    db.close();
  }
}

async function writeKey(key, value) {
  const db = await openDb();
  try {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, key);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("The browser aborted saving."));
    });
  } finally {
    db.close();
  }
}

export async function loadLibrary() {
  const value = await readKey("library");
  if (!value || !Array.isArray(value.items)) return emptyLibrary();
  return {
    format: "devistic-bookmarks",
    version: 1,
    items: value.items,
    conflicts: Array.isArray(value.conflicts) ? value.conflicts : [],
  };
}

export async function saveLibrary(library) {
  await writeKey("library", {
    format: "devistic-bookmarks",
    version: 1,
    items: library.items || [],
    conflicts: library.conflicts || [],
  });
}

export async function loadSettings() {
  const value = await readKey("settings");
  return value && typeof value === "object" ? value : {};
}

export async function saveSettings(settings) {
  await writeKey("settings", settings);
}

export async function loadFileHandle() {
  return readKey("file-handle");
}

export async function saveFileHandle(handle) {
  await writeKey("file-handle", handle || null);
}
