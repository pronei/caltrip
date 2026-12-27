// Tabs left open across a deploy. The site serves only the current deploy's /_astro/ files, so the worker keeps the
// previous deploy's, and only those: pages and data come from the current deploy's cache alone. A tab whose chunk is
// gone anyway reloads once (Base.astro). The generated worker and the page's inline script run here against stubs.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { GET } from "../src/pages/sw.js.ts";

const ORIGIN = "https://caltrip.test";
const source = await GET().text();
const path = (k: any) => new URL(typeof k === "string" ? k : k.url, ORIGIN).pathname;

/** One browser's Cache Storage, shared by the deploys: caches in the order they were made, as the spec has it. */
function storage() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return {
      match: async (k: any) => store.get(path(k))?.clone(),
      put: async (k: any, v: Response) => void store.set(path(k), v),
      keys: async () => [...store.keys()].map((p) => ({ url: ORIGIN + p })),
      delete: async (k: any) => store.delete(path(k)),
      add: async (k: any) => void store.set(path(k), new Response("added")),
    };
  };
  const match = async (k: any) => [...stores.values()].find((s) => s.has(path(k)))?.get(path(k))?.clone();
  return { stores, caches: { open, match, keys: async () => [...stores.keys()], delete: async (k: string) => stores.delete(k) } };
}

type Site = Record<string, string>;
/** Deploy `name`'s worker, on a network that serves `site` (null: no network). */
function deploy(name: string, disk: ReturnType<typeof storage>, net: { site: Site | null }) {
  const handlers: Record<string, (e: any) => void> = {};
  const self = { addEventListener: (t: string, f: any) => (handlers[t] = f), skipWaiting() {}, clients: { claim() {}, matchAll: async () => [] } };
  const fetch = async (r: any) => {
    if (!net.site) throw new TypeError("offline");
    const body = net.site[path(r)];
    return new Response(body ?? "not found", { status: body === undefined ? 404 : 200 });
  };
  const code = source.replace(/const CACHE = "[^"]+"/, `const CACHE = "caltrip-${name}"`);
  new Function("self", "caches", "fetch", "location", code)(self, disk.caches, fetch, { origin: ORIGIN });
  const run = async (type: string, event: object = {}) => {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    handlers[type]!({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p) });
    const res = await answer;
    await Promise.all(waits);
    return res;
  };
  return {
    start: async () => { await run("install"); await run("activate"); },
    get: async (url: string, mode = "cors") => {
      const res = await run("fetch", { request: { method: "GET", url: ORIGIN + url, mode } });
      return res?.ok ? res.text() : res?.status;
    },
  };
}
const site = (n: number): Site => ({
  "/timetable/": `timetable ${n} "/_astro/table.${n}.js"`,
  "/plan/": `plan ${n}`,
  "/schedule/millbrae.json": `schedule ${n}`,
  "/places/places.json": `places ${n}`,
  [`/_astro/table.${n}.js`]: `table ${n}`,
  [`/_astro/runs.${n}.js`]: `runs ${n}`,
  "/_astro/same.js": "same",
});

/** Deploys 1..n, each visited once: its page, a timetable, the places and its own chunk. */
async function visited(n: number) {
  const disk = storage(), net: { site: Site | null } = { site: null };
  let sw!: ReturnType<typeof deploy>;
  for (let i = 1; i <= n; i++) {
    net.site = site(i);
    sw = deploy(String(i), disk, net);
    await sw.start();
    await sw.get("/plan/", "navigate");
    for (const u of ["/schedule/millbrae.json", "/places/places.json", `/_astro/runs.${i}.js`]) await sw.get(u);
  }
  return { disk, net, sw };
}
async function next(n: number, at: Awaited<ReturnType<typeof visited>>) {
  at.net.site = site(n);
  const sw = deploy(String(n), at.disk, at.net);
  await sw.start();
  return sw;
}

describe("the service worker and a tab from an older deploy", () => {
  it("is a script that parses", () => {
    expect(() => new Function(source)).not.toThrow();
  });

  it("starts with one cache on a first visit", async () => {
    const { disk } = await visited(1);
    expect([...disk.stores.keys()]).toEqual(["caltrip-1"]);
  });

  it("serves the previous deploy's chunks, which the site no longer has", async () => {
    const sw = await next(2, await visited(1));
    expect(await sw.get("/_astro/runs.1.js")).toBe("runs 1");
    expect(await sw.get("/_astro/never-kept.1.js")).toBe(404);
  });

  it("keeps one older cache with nothing but hashed files in it", async () => {
    const at = await visited(2);
    await next(3, at);
    expect([...at.disk.stores.keys()]).toEqual(["caltrip-2", "caltrip-3"]);
    expect([...at.disk.stores.get("caltrip-2")!.keys()].filter((p) => !p.startsWith("/_astro/"))).toEqual([]);
  });

  it("no longer has a chunk from two deploys back", async () => {
    const sw = await next(3, await visited(2));
    expect(await sw.get("/_astro/runs.1.js")).toBe(404);
    expect(await sw.get("/_astro/runs.2.js")).toBe("runs 2");
  });

  it("copies an older file a page still uses, so the next deploy doesn't take it away", async () => {
    const at = await visited(1);
    await (await next(2, at)).get("/_astro/runs.1.js");
    expect(await (await next(3, at)).get("/_astro/runs.1.js")).toBe("runs 1");
  });

  it("never answers a page or a timetable from an older deploy, even offline", async () => {
    const at = await visited(1);
    const sw = await next(2, at);
    // Left behind by the old worker after the new one tidied up.
    await (await at.disk.caches.open("caltrip-1")).put("/schedule/millbrae.json", new Response("schedule 1"));
    await (await at.disk.caches.open("caltrip-1")).put("/plan/", new Response("plan 1"));
    at.net.site = null;
    expect(await sw.get("/plan/", "navigate")).toMatch(/^timetable 2/);
    expect(await sw.get("/schedule/millbrae.json")).toBe(0); // Response.error()
    expect(await sw.get("/_astro/runs.1.js")).toBe("runs 1");
  });

  it("reads this deploy's cache before the older one", async () => {
    const at = await visited(1);
    const sw = await next(2, at);
    await (await at.disk.caches.open("caltrip-1")).put("/_astro/same.js", new Response("older"));
    await (await at.disk.caches.open("caltrip-2")).put("/_astro/same.js", new Response("current"));
    expect(await sw.get("/_astro/same.js")).toBe("current");
  });

  it("carries the newest places files over (#164)", async () => {
    const at = await visited(1);
    // An older cache that was never tidied: its copy must not win over the newer deploy's.
    const { stores } = at.disk;
    const one = stores.get("caltrip-1")!;
    stores.clear();
    stores.set("caltrip-0", new Map([["/places/places.json", new Response("places 0")]]));
    stores.set("caltrip-1", one);
    const sw = await next(2, at);
    at.net.site = null;
    expect(await sw.get("/places/places.json")).toBe("places 1");
    expect([...stores.keys()]).toEqual(["caltrip-1", "caltrip-2"]);
  });
});

describe("Base.astro's reload when a chunk is gone", () => {
  const base = readFileSync(new URL("../src/layouts/Base.astro", import.meta.url), "utf8");
  const script = [...base.matchAll(/<script is:inline>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((x) => x.includes("vite:preloadError"))!;

  function page({ html, onLine = true, kept = new Map<string, string>(), blocked = false }: { html: string | null; onLine?: boolean; kept?: Map<string, string>; blocked?: boolean }) {
    let fail!: (e: object) => void;
    const reload = vi.fn(), preventDefault = vi.fn();
    const fetch = vi.fn(async () => { if (html === null) throw new TypeError("Failed to fetch"); return new Response(html); });
    const deny = () => { throw new DOMException("denied", "SecurityError"); };
    const sessionStorage = blocked ? { getItem: deny, setItem: deny } : { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: unknown) => void kept.set(k, String(v)) };
    const document = { querySelectorAll: () => [{ getAttribute: (a: string) => (a === "component-url" ? "/_astro/Ride.old.js" : null) }] };
    new Function("addEventListener", "navigator", "fetch", "document", "sessionStorage", "location", script)(
      (_: string, f: any) => (fail = f), { onLine }, fetch, document, sessionStorage, { pathname: "/ride/526/", reload });
    return { reload, fetch, preventDefault, kept, fail: async () => { fail({ preventDefault }); await new Promise((r) => setTimeout(r, 5)); } };
  }
  const NEW = '<astro-island component-url="/_astro/Ride.new.js">', SAME = '<astro-island component-url="/_astro/Ride.old.js">';

  it("reloads once when the site has a new deploy, and not again at once", async () => {
    const p = page({ html: NEW });
    await p.fail();
    await p.fail();
    expect(p.reload).toHaveBeenCalledTimes(1);
    const again = page({ html: NEW, kept: p.kept }); // the page after its reload
    await again.fail();
    expect(again.reload).not.toHaveBeenCalled();
  });
  it("reloads again for a deploy later on", async () => {
    const p = page({ html: NEW, kept: new Map([["caltrip.reloadedAt", String(Date.now() - 700_000)]]) });
    await p.fail();
    expect(p.reload).toHaveBeenCalledTimes(1);
  });
  it("leaves the page, and the island's own handling, alone when the deploy is the same", async () => {
    const p = page({ html: SAME });
    await p.fail();
    expect(p.reload).not.toHaveBeenCalled();
    expect(p.preventDefault).not.toHaveBeenCalled();
  });
  it("does nothing offline, with the network failing, or without storage", async () => {
    const off = page({ html: NEW, onLine: false });
    await off.fail();
    expect(off.fetch).not.toHaveBeenCalled();
    for (const p of [off, page({ html: null }), page({ html: NEW, blocked: true })]) {
      await p.fail();
      expect(p.reload).not.toHaveBeenCalled();
    }
  });
});
