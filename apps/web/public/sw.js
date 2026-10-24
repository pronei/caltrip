// Caltrip service worker: keeps the timetable (and every page you visit) readable offline.
// Pages: network first, cache as fallback. Built assets and fonts: cache first.
const CACHE = "caltrip-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const put = (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(put).catch(async () =>
      (await caches.match(req, { ignoreVary: true })) ?? (await caches.match("/timetable/")) ?? (await caches.match("/timetable")) ?? Response.error()));
    return;
  }
  if (url.pathname.startsWith("/_astro/") || /\.(woff2?|svg)$/.test(url.pathname)) {
    // Match on the path alone: module requests differ in mode/Vary, and Astro retries with ?astro-retry=.
    e.respondWith(caches.match(url.pathname, { ignoreVary: true, ignoreSearch: true }).then((hit) => hit ?? fetch(req).then(put)));
  }
});
