// /sw.js, written at build time so every deploy gets its own cache name: a new worker installs and takes over
// (_headers serves this file with no-cache, so browsers check it each visit). Of the older deploys' caches it keeps
// the newest one's /_astro/ files and deletes the rest: a tab still open on the previous deploy imports its chunks by
// their old names, which the site no longer serves. Every lookup reads this deploy's own cache first, and only
// /_astro/ requests, whose names carry a hash of what is in them, go on to the older one, so an old page or timetable
// is never shown for a new one. A tab older than that, or one whose chunk was never kept, reloads itself (Base.astro).
//
// What it keeps for offline use, in one cache per deploy:
//   - pages: network first, the cached copy offline. It keeps /timetable/, Now, Plan, Alerts and ride pages as
//     visited, and of the station pages only the last one visited. Offline, a page it doesn't have falls back to
//     /timetable/.
//   - /schedule/<station>.json (the islands' timetables): network first, the four most recent kept.
//   - /places/places.json and /places/stops.json (place search on Stations): network first, the last copy kept, and
//     carried over to the next deploy's cache. They change only when tools/map is rerun, so after one search, place
//     search works offline, across deploys too.
//   - /_astro/* (hashed build output) and fonts: cache first. A file found only in the previous deploy's cache is
//     copied into this one, since a page in use needs it and the next deploy deletes that cache. What a page loaded
//     before this worker controlled it is kept from the page's `caltrip-keep` message, the page it was opened from at
//     install, and the chunks those name: Vite lists every chunk a dynamic import needs in the importing chunk
//     (`__vite__mapDeps`), so the worker follows them and doesn't depend on when a message arrives or on the rider
//     staying on the page (#140).
// A region under its own address (/sac/) is kept by the same rules, read after its prefix: its own last station page, its
// own four schedules, its own places files. Offline, a page of it that isn't kept falls back to its home first.
// The live service is another origin and isn't cached here: islands keep the last live copy themselves (lib/live.ts)
// and show it stale, with its age. When a page is opened while the network is down, the worker tells it, and the
// OfflineBanner (Base.astro) says what is being shown.
//
// It also shows the reminders the live service pushes ("Remind me", docs/roadmap/remind-me.md), with the site closed
// too, and opens the site when one is tapped.
import { caltrainData } from "@caltrip/data/caltrain";
import { SITE_REGIONS } from "../lib/region";

const VERSION = `${caltrainData.feed.version}-${Date.now().toString(36)}`;

const PREFIXES = SITE_REGIONS.map((r) => r.prefix).filter(Boolean);

const worker = (version: string) => `// Caltrip service worker, build ${version}. Source: apps/web/src/pages/sw.js.ts
const CACHE = "caltrip-${version}";
const KEEP_SCHEDULES = 4;
// The regions under their own address. regionOf("/sac/map/") is "/sac" and inRegion of it "/map/"; the Bay's is "".
const PREFIXES = ${JSON.stringify(PREFIXES)};
const regionOf = (p) => PREFIXES.find((x) => p === x || p.startsWith(x + "/")) || "";
const inRegion = (p) => p.slice(regionOf(p).length) || "/";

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
    if (!url || inRegion(url.pathname).startsWith("/map") || url.pathname === "/timetable/") return;
    const res = await fetch(url.pathname, { cache: "no-cache" });
    if (!res.ok) return;
    const names = (await res.clone().text()).match(/\\/_astro\\/[^"'\\s)]+/g) || [];
    await keep(url.pathname, res, pageKey(url));
    await keepChunks(await caches.open(CACHE), names);
  })().catch(() => {}));
});

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  // caches.keys() lists caches in the order they were made, so reversed, the previous deploy's comes first. After a
  // rollback that is still the deploy the open tabs are on, which the build time in the name wouldn't say.
  const mine = await caches.open(CACHE);
  const older = (await caches.keys()).filter((k) => k.startsWith("caltrip-") && k !== CACHE).reverse();
  for (const [i, k] of older.entries()) {
    const old = await caches.open(k);
    for (const r of await old.keys()) {
      const path = new URL(r.url).pathname;
      // The places files change only when tools/map reruns: carry them over from older deploys, so place search keeps
      // working offline across a deploy (#164). A copy this deploy already has wins, then the newest.
      if (inRegion(path).startsWith("/places/") && !(await mine.match(r))) {
        const res = await old.match(r);
        if (res) await mine.put(r, res);
      }
      // The previous deploy's tabs need its hashed files and nothing else of it.
      if (i === 0 && !path.startsWith("/_astro/")) await old.delete(r);
    }
    if (i > 0) await caches.delete(k);
  }
  await self.clients.claim();
})()));

const isStation = (p) => /^\\/stations\\/[^/]+\\/?$/.test(inRegion(p));
const pageKey = (url) => (url.pathname.endsWith("/") ? url.pathname : url.pathname + "/");

async function keep(req, res, key) {
  const c = await caches.open(CACHE);
  const path = new URL(typeof key === "string" ? key : req.url, location.origin).pathname;
  const region = regionOf(path);
  // One station page in each region: the last one visited.
  if (isStation(path)) for (const r of await c.keys()) { const p = new URL(r.url).pathname; if (isStation(p) && regionOf(p) === region && p !== path) await c.delete(r); }
  if (inRegion(path).startsWith("/schedule/")) {
    const old = (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith(region + "/schedule/") && new URL(r.url).pathname !== path);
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
  const region = regionOf(url.pathname), path = inRegion(url.pathname);
  if (req.mode === "navigate") {
    // Map pages need tiles from the network; they aren't kept.
    const cacheable = !path.startsWith("/map");
    e.respondWith(fetch(req).then((res) => {
      if (res.ok && cacheable) e.waitUntil(keep(req, res.clone(), pageKey(url)));
      return res;
    }).catch(async () => {
      e.waitUntil(offline());
      const c = await caches.open(CACHE);
      return (await c.match(pageKey(url), { ignoreSearch: true })) || (region && (await c.match(region + "/"))) || (await c.match("/timetable/")) || Response.error();
    }));
    return;
  }
  if (path.startsWith("/schedule/") || path.startsWith("/places/") || path === "/map/timetable.json" || path === "/map/network.json") {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) e.waitUntil(keep(req, res.clone(), url.pathname));
      return res;
    }).catch(async () => (await (await caches.open(CACHE)).match(url.pathname)) || Response.error()));
    return;
  }
  if (url.pathname.startsWith("/_astro/") || /\\.(woff2?|svg)$/.test(url.pathname)) {
    // Match on the path alone: module requests differ in mode/Vary, and Astro retries with ?astro-retry=.
    const how = { ignoreVary: true, ignoreSearch: true };
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(url.pathname, how);
      if (hit) return hit;
      // A hashed file this deploy hasn't kept: the previous deploy's cache may have it.
      const res = (url.pathname.startsWith("/_astro/") && (await caches.match(url.pathname, how))) || (await fetch(req));
      if (res.ok) e.waitUntil(c.put(url.pathname, res.clone()));
      return res;
    })());
  }
});

// A reminder, as the live service wrote it. Something is always shown, even for a push that can't be read: the
// subscription promises a visible notification for each push, and a browser may end it after a silent one.
async function showReminder(d) {
  const r = d && typeof d === "object" ? d : {};
  const text = (v, otherwise) => (typeof v === "string" && v ? v : otherwise);
  const id = text(r.id, "");
  await self.registration.showNotification(text(r.title, "Caltrip reminder"), {
    body: text(r.body, "Open Caltrip for the current times."),
    tag: text(r.tag, "caltrip-r"),
    icon: "/icon-192.png",
    data: { url: text(r.url, "/"), id },
  });
  // Open pages put their button back at rest (islands/useReminder.ts).
  if (id) for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: "window" })) c.postMessage({ type: "caltrip-reminder-fired", id });
}

self.addEventListener("push", (e) => {
  let d = null;
  try { d = e.data.json(); } catch { /* nothing readable in it: the general text is shown */ }
  e.waitUntil(showReminder(d));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const id = (e.notification.data && e.notification.data.id) || "";
  let to = location.origin + "/";
  try {
    const u = new URL(e.notification.data.url, location.origin);
    // A blob: address has this origin too.
    if (u.origin === location.origin && u.protocol.startsWith("http")) to = u.href;
  } catch { /* no address: Now */ }
  // The id goes along, so a page that opens knows its reminder has rung (islands/useReminder.ts).
  const at = id && !to.includes("#") ? to + "#rang=" + encodeURIComponent(id) : to;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ includeUncontrolled: true, type: "window" })).filter((c) => new URL(c.url).origin === location.origin);
    const win = open.find((c) => c.url === to) || open[0];
    if (win) {
      // A window this worker doesn't control can't be navigated: open another.
      try {
        await win.focus();
        if (win.url !== to) await win.navigate(at);
        else if (id) win.postMessage({ type: "caltrip-reminder-fired", id, tapped: true });
        return;
      } catch { /* below */ }
    }
    await self.clients.openWindow(at);
  })());
});
`;

export function GET() {
  return new Response(worker(VERSION), { headers: { "content-type": "text/javascript; charset=utf-8" } });
}
