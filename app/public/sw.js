// RAHASYA service worker. It caches ONLY the app shell (page HTML, which holds no personal data) and public static
// files. It never caches /api responses, cross-origin requests, non-GET requests or RSC data requests. Family and
// health data live in the page's own on-device storage and never pass through here.
const VERSION = "rahasya-shell-v1";
const SHELL = ["/", "/saved", "/product", "/barcode", "/compare", "/family", "/more", "/about"];
const STATIC = /^\/(_next\/static\/|icons\/|vendor\/|favicon\.ico$|manifest\.webmanifest$)/;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
// The page sends the static files it already loaded, so the first visit also works offline afterwards.
self.addEventListener("message", (e) => {
  if (e.data?.type !== "cache-static" || !Array.isArray(e.data.urls)) return;
  const urls = e.data.urls.filter((u) => {
    try {
      const x = new URL(u, self.location.origin);
      return x.origin === self.location.origin && STATIC.test(x.pathname);
    } catch {
      return false;
    }
  });
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(urls.map((u) => c.add(u).catch(() => undefined)))));
});

const cacheable = (req, url) =>
  req.method === "GET" && url.origin === self.location.origin && !url.pathname.startsWith("/api/") && !req.headers.has("RSC") && !url.searchParams.has("_rsc");

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (!cacheable(req, url)) return; // the network handles it, uncached
  if (STATIC.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }
  if (req.mode === "navigate" && SHELL.includes(url.pathname)) {
    // Network first (fresh shell online); the cached shell when offline. Query strings don't change the shell.
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(url.pathname, res.clone()));
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit || Response.error())),
    );
  }
});
