const DB_NAME = 'devistic-contacts';
const DB_VERSION = 1;

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('contacts')) db.createObjectStore('contacts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
      if (!db.objectStoreNames.contains('tombstones')) db.createObjectStore('tombstones', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(wrap(request.result));
  });
}

function wrap(db) {
  return {
    getAll: (store) => run(db, store, 'readonly', (os) => os.getAll()),
    get: (store, key) => run(db, store, 'readonly', (os) => os.get(key)),
    put: (store, value, key) => run(db, store, 'readwrite', (os) => (key === undefined ? os.put(value) : os.put(value, key))),
    del: (store, key) => run(db, store, 'readwrite', (os) => os.delete(key)),
    clear: (store) => run(db, store, 'readwrite', (os) => os.clear()),
    entries: (store) => entries(db, store),
  };
}

function entries(db, store) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).openCursor();
    const rows = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(rows);
        return;
      }
      rows.push([cursor.key, cursor.value]);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

function run(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = fn(tx.objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
