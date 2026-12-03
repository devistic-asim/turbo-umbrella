/** IndexedDB document, token, and optional file handle. Nothing is sent anywhere by this file. */

const DB_NAME = "roz";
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

function finish(db, tx, request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("Storage was aborted."));
    };
  });
}

export async function loadValue(key) {
  const db = await openDb();
  const tx = db.transaction("kv", "readonly");
  return finish(db, tx, tx.objectStore("kv").get(key));
}

export async function saveValue(key, value) {
  const db = await openDb();
  const tx = db.transaction("kv", "readwrite");
  return finish(db, tx, tx.objectStore("kv").put(value, key));
}

export async function deleteValue(key) {
  const db = await openDb();
  const tx = db.transaction("kv", "readwrite");
  return finish(db, tx, tx.objectStore("kv").delete(key));
}
