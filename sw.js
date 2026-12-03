const CACHE = "devistic-vault-static-v1";
const PRECACHE = [
  "/",
  "/index.html",
  "/oauth.html",
  "/css/app.css",
  "/js/theme-init.js",
  "/js/dom.js",
  "/js/idb.js",
  "/js/oauth.js",
  "/js/app.js",
  "/shared/bytes.js",
  "/shared/crypto.js",
  "/shared/vault.js",
  "/shared/totp.js",
  "/shared/passwords.js",
  "/shared/hibp.js",
  "/shared/csv.js",
  "/shared/import.js",
  "/shared/export.js",
  "/shared/remote.js",
  "/shared/origins.js",
  "/icons/icon.svg",
  "/icons/icon192.png",
  "/icons/icon512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_devistic/")) return;
  event.respondWith((async () => {
    const cached = await caches.match(event.request);
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok && fresh.type === "basic") {
        const cache = await caches.open(CACHE);
        cache.put(event.request, fresh.clone());
      }
      return fresh;
    } catch (error) {
      if (cached) return cached;
      if (event.request.mode === "navigate") {
        const home = await caches.match("/index.html");
        if (home) return home;
      }
      throw error;
    }
  })());
});
