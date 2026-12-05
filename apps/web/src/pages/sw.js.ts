// /sw.js, written at build time so every deploy gets its own cache name: a new worker installs, takes over, and
// deletes the caches of older deploys (_headers serves this file with no-cache, so browsers check it each visit).
//
// What it keeps for offline use, in one cache per deploy:
//   - pages: network first, the cached copy offline. It keeps /timetable/, Now, Plan, Alerts and ride pages as
//     visited, and of the station pages only the last one visited. Offline, a page it doesn't have falls back to
//     /timetable/.
//   - /schedule/<station>.json (the islands' timetables): network first, the four most recent kept.
//   - /places/places.json and /places/stops.json (place search on Stations): network first, the last copy kept, and
//     carried over to the next deploy's cache. They change only when tools/map is rerun, so after one search, place
//     search works offline, across deploys too.
//   - /_astro/* (hashed build output) and fonts: cache first. What a page loaded before this worker controlled it is
//     kept from the page's `caltrip-keep` message, the page it was opened from at install, and the chunks those name:
//     Vite lists every chunk a dynamic import needs in the importing chunk (`__vite__mapDeps`), so the worker follows
//     them and doesn't depend on when a message arrives or on the rider staying on the page (#140).
// The live service is another origin and isn't cached here: islands keep the last live copy themselves (lib/live.ts)
// and show it stale, with its age. When a page is opened while the network is down, the worker tells it, and the
// OfflineBanner (Base.astro) says what is being shown.
import { caltrainData } from "@caltrip/data/caltrain";

const VERSION = `${caltrainData.feed.version}-${Date.now().toString(36)}`;

const worker = (version: string) => `// Caltrip service worker, build ${version}. Source: apps/web/src/pages/sw.js.ts
const CACHE = "caltrip-${version}";
const KEEP_SCHEDULES = 4;

self.addEventListener("install", (e) => {
  self.skipWaiting();
  // The timetable works offline from the first visit after a deploy, with the files its HTML names.
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    const res = await fetch("/timetable/", { cache: "no-cache" });
    if (!res.ok) return;
    const html = await res.clone().text();
    await c.put("/timetable/", res);
    const assets = [...new Set(html.match(/\\/_astro\\/[^"'\\s)]+/g) || [])];
    await Promise.all(assets.map((u) => c.add(u).catch(() => {})));
    await keepChunks(c, assets);
  }).catch(() => {}));
  // The page that registered this worker was loaded before it controlled anything: keep that page and the chunks it
  // names and, through them, the ones its islands import after hydration. A rider who leaves at once, or a page that
  // never sends its list, still has the first visit offline.
  e.waitUntil((async () => {
    const [client] = (await self.clients.matchAll({ includeUncontrolled: true, type: "window" })).filter((cl) => new URL(cl.url).origin === location.origin);
    const url = client && new URL(client.url);
    if (!url || url.pathname.startsWith("/map") || url.pathname === "/timetable/") return;
    const res = await fetch(url.pathname, { cache: "no-cache" });
    if (!res.ok) return;
    const names = (await res.clone().text()).match(/\\/_astro\\/[^"'\\s)]+/g) || [];
    await keep(url.pathname, res, pageKey(url));
    await keepChunks(await caches.open(CACHE), names);
  })().catch(() => {}));
});

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  // The places files change only when tools/map reruns: carry them over from older deploys before their caches go,
  // so place search keeps working offline across a deploy (#164). A copy this deploy already has wins.
  const mine = await caches.open(CACHE);
  for (const k of await caches.keys()) {
    if (!k.startsWith("caltrip-") || k === CACHE) continue;
    const old = await caches.open(k);
    for (const r of await old.keys()) {
      if (!new URL(r.url).pathname.startsWith("/places/") || (await mine.match(r))) continue;
      const res = await old.match(r);
      if (res) await mine.put(r, res);
    }
    await caches.delete(k);
  }
  await self.clients.claim();
})()));

const isStation = (p) => /^\\/stations\\/[^/]+\\/?$/.test(p);
const pageKey = (url) => (url.pathname.endsWith("/") ? url.pathname : url.pathname + "/");

async function keep(req, res, key) {
  const c = await caches.open(CACHE);
  const path = new URL(typeof key === "string" ? key : req.url, location.origin).pathname;
  // One station page: the last one visited.
  if (isStation(path)) for (const r of await c.keys()) { const p = new URL(r.url).pathname; if (isStation(p) && p !== path) await c.delete(r); }
  if (path.startsWith("/schedule/")) {
    const old = (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith("/schedule/") && new URL(r.url).pathname !== path);
    for (const r of old.slice(0, Math.max(0, old.length - (KEEP_SCHEDULES - 1)))) await c.delete(r);
  }
  await c.put(key, res);
}

// Keeps /_astro/ files and every file they name, as far down as it goes: "_astro/x.js" in a dynamic import's dependency
// list and "./x.js" in an import. Files already kept are read from the cache; the rest are fetched and stored.
const NAMED = /(?:_astro\\/|\\.\\/)([\\w.-]+\\.(?:js|css))/g;
async function keepChunks(c, paths) {
  const seen = new Set();
  let level = paths.map((p) => p.split("?")[0]).filter((p) => p.startsWith("/_astro/"));
  while (level.length && seen.size < 200) {
    level = [...new Set(level)].filter((p) => !seen.has(p));
    level.forEach((p) => seen.add(p));
    level = (await Promise.all(level.map(async (p) => {
      let res = await c.match(p);
      if (!res) {
        const got = await fetch(p).catch(() => null);
        if (!got?.ok) return [];
        await c.put(p, got.clone());
        res = got;
      }
      return p.endsWith(".js") ? [...(await res.text()).matchAll(NAMED)].map((m) => "/_astro/" + m[1]) : [];
    }))).flat();
  }
}

async function offline() {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ type: "caltrip-offline" });
}

self.addEventListener("message", (e) => {
  // A page lists what it loaded before this worker controlled it: keep it too.
  if (e.data?.type !== "caltrip-keep") return;
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await Promise.all((e.data.urls || []).map(async (u) => {
      const url = new URL(u, location.origin);
      if (url.origin !== location.origin || (await c.match(url.pathname, { ignoreSearch: true }))) return;
      const res = await fetch(url.pathname).catch(() => null);
      if (res?.ok) await keep(url.pathname, res, url.pathname);
    }));
    // The chunks those import later (Now's hero, #140) finish after the page builds this list and are not in it.
    await keepChunks(c, (e.data.urls || []).map((u) => new URL(u, location.origin)).filter((u) => u.origin === location.origin).map((u) => u.pathname));
  }));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    // Map pages need tiles from the network; they aren't kept.
    const cacheable = !url.pathname.startsWith("/map");
    e.respondWith(fetch(req).then((res) => {
      if (res.ok && cacheable) e.waitUntil(keep(req, res.clone(), pageKey(url)));
      return res;
    }).catch(async () => {
      e.waitUntil(offline());
      return (await caches.match(pageKey(url), { ignoreSearch: true })) || (await caches.match("/timetable/")) || Response.error();
    }));
    return;
  }
  if (url.pathname.startsWith("/schedule/") || url.pathname.startsWith("/places/") || url.pathname === "/map/timetable.json" || url.pathname === "/map/network.json") {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) e.waitUntil(keep(req, res.clone(), url.pathname));
      return res;
    }).catch(async () => (await caches.match(url.pathname)) || Response.error()));
    return;
  }
  if (url.pathname.startsWith("/_astro/") || /\\.(woff2?|svg)$/.test(url.pathname)) {
    // Match on the path alone: module requests differ in mode/Vary, and Astro retries with ?astro-retry=.
    e.respondWith(caches.match(url.pathname, { ignoreVary: true, ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(url.pathname, copy))); }
      return res;
    })));
  }
});
`;

export function GET() {
  return new Response(worker(VERSION), { headers: { "content-type": "text/javascript; charset=utf-8" } });
}
