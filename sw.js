/* Offline shell for Roz. Same-origin files only. No analytics. */
const CACHE = "roz-shell-v1";
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/boot.js",
  "./assets/styles.css",
  "./assets/app.js",
  "./assets/dates.js",
  "./assets/recurrence.js",
  "./assets/streaks.js",
  "./assets/parse.js",
  "./assets/model.js",
  "./assets/crypto-box.js",
  "./assets/text.js",
  "./assets/github.js",
  "./assets/i18n.js",
  "./assets/store.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(request);
      if (fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    } catch (error) {
      const cached = await cache.match(request) || await cache.match("./index.html");
      if (cached) return cached;
      throw error;
    }
  })());
});
