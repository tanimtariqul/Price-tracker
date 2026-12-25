/* Price Scan service worker: keeps the app page and the barcode scanner
   on the phone so the app opens and scans with no internet.
   Sheet data is NOT cached here - index.html keeps the last good copy in
   localStorage and shows it under a red "No internet" banner.
   When index.html changes, bump APP_VERSION there AND the version in
   CACHE below (keep the two numbers the same). */
const CACHE = "price-scan-v18";
const SCANNER_FILES = [
  "https://cdn.jsdelivr.net/npm/zxing-wasm@2.2.4/dist/es/reader/index.js",
  "https://cdn.jsdelivr.net/npm/zxing-wasm@2.2.4/dist/es/share.js",
  "https://cdn.jsdelivr.net/npm/zxing-wasm@2.2.4/dist/es/reader/zxing_reader.wasm"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // App page first, then the scanner files (one failing must not block the rest)
    await cache.add("./index.html").catch(() => {});
    await Promise.all(SCANNER_FILES.map(url => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;   // saving (+ Add item) always goes to the network
  const url = new URL(req.url);

  // Scanner files: cache first (they never change for this version)
  if (SCANNER_FILES.includes(url.href)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      const cache = await caches.open(CACHE);
      cache.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }

  // The app page itself: network first so updates arrive, cache when offline
  const isPage = url.origin === self.location.origin &&
    (req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html"));
  if (isPage) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put("./index.html", res.clone()).catch(() => {});
        return res;
      } catch (e) {
        const hit = await caches.match("./index.html");
        if (hit) return hit;
        throw e;
      }
    })());
  }
  // Everything else (Google Sheet data, invoice links): network only.
  // index.html handles offline data itself with its saved copy + banner.
});
