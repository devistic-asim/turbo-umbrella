const DB_NAME = 'devistic-pictures';
const DB_VERSION = 1;

let opening;

function openDb() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('images')) {
        const images = db.createObjectStore('images', { keyPath: 'id' });
        images.createIndex('createdAt', 'createdAt');
        images.createIndex('albumId', 'albumId');
      }
      if (!db.objectStoreNames.contains('albums')) db.createObjectStore('albums', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('STORAGE'));
  });
  return opening;
}

function transaction(names, mode, run) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let request;
    try { request = run(tx); }
    catch (error) { reject(error); return; }
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error || new Error('STORAGE'));
    tx.onabort = () => reject(tx.error || new Error('STORAGE'));
  }));
}

export function allImages() {
  return transaction('images', 'readonly', (tx) => tx.objectStore('images').getAll());
}

export function allAlbums() {
  return transaction('albums', 'readonly', (tx) => tx.objectStore('albums').getAll());
}

export function putImage(image) {
  return transaction('images', 'readwrite', (tx) => tx.objectStore('images').put(image));
}

export function putAlbum(album) {
  return transaction('albums', 'readwrite', (tx) => tx.objectStore('albums').put(album));
}

export function deleteImage(id) {
  return transaction('images', 'readwrite', (tx) => tx.objectStore('images').delete(id));
}

export function deleteAlbum(id) {
  return transaction('albums', 'readwrite', (tx) => tx.objectStore('albums').delete(id));
}

export function getSetting(key) {
  return transaction('settings', 'readonly', (tx) => tx.objectStore('settings').get(key))
    .then((row) => (row ? row.value : undefined));
}

export function putSetting(key, value) {
  return transaction('settings', 'readwrite', (tx) => tx.objectStore('settings').put({ key, value }));
}

export function deleteSetting(key) {
  return transaction('settings', 'readwrite', (tx) => tx.objectStore('settings').delete(key));
}

export function writeLibrary(albums, images, mode) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(['images', 'albums'], 'readwrite');
    const imageStore = tx.objectStore('images');
    const albumStore = tx.objectStore('albums');
    if (mode === 'replace') {
      imageStore.clear();
      albumStore.clear();
    }
    for (const album of albums) albumStore.put(album);
    for (const image of images) imageStore.put(image);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('STORAGE'));
    tx.onabort = () => reject(tx.error || new Error('STORAGE'));
  }));
}
