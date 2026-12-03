const CACHE = 'pictures-shell-v1';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './manifest.webmanifest',
  './icons/favicon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/app.js',
  './js/base64.js',
  './js/backup.js',
  './js/crc32.js',
  './js/crypto-box.js',
  './js/data-uri.js',
  './js/db.js',
  './js/folder-sync.js',
  './js/format.js',
  './js/github-sync.js',
  './js/i18n.js',
  './js/library.js',
  './js/metadata.js',
  './js/prepare-image.js',
  './js/theme.js',
  './js/zip.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html'))));
});
