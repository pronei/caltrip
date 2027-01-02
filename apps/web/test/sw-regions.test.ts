// A region under its own address (/sac/) is kept offline by the Bay's rules, read after its prefix, and neither region
// pushes the other's pages or files out. The generated worker runs here against stubbed caches and fetch.
import { expect, it } from "vitest";
import { GET } from "../src/pages/sw.js.ts";

const source = await GET().text();

function worker() {
  let online = true;
  const handlers: Record<string, (e: any) => void> = {};
  const store = new Map<string, Response>();
  const path = (k: any) => new URL(typeof k === "string" ? k : k.url, "https://caltrip.test").pathname;
  const cache = {
    match: async (k: any) => store.get(path(k))?.clone(),
    put: async (k: any, v: Response) => void store.set(path(k), v),
    keys: async () => [...store.keys()].map((p) => ({ url: `https://caltrip.test${p}` })),
    delete: async (k: any) => store.delete(path(k)),
    add: async () => {},
  };
  const caches = { open: async () => cache, match: (k: any) => cache.match(k), keys: async () => [], delete: async () => true };
  const self = { addEventListener: (t: string, f: any) => (handlers[t] = f), skipWaiting() {}, clients: { claim() {}, matchAll: async () => [] } };
  const fetch = async (r: Request | string) => { if (!online) throw new TypeError("offline"); return new Response(path(typeof r === "string" ? r : r.url)); };
  new Function("self", "caches", "fetch", "location", source)(self, caches, fetch, { origin: "https://caltrip.test" });
  const ask = async (url: string, mode = "cors") => {
    let answer: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    handlers.fetch!({ request: { method: "GET", url: `https://caltrip.test${url}`, mode }, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    const res = answer ? await answer.catch(() => null) : undefined; // undefined: the worker let the request through
    await Promise.all(waits);
    return res?.ok ? res.text() : res;
  };
  return { open: (url: string) => ask(url, "navigate"), get: ask, down: () => { online = false; }, kept: () => [...store.keys()].sort() };
}

it("keeps the last station page of each region, and no map page", async () => {
  const w = worker();
  for (const p of ["/stations/millbrae/", "/stations/palo-alto/", "/sac/stations/a/", "/sac/stations/b/", "/sac/stations/", "/sac/map/", "/sac/"]) await w.open(p);
  expect(w.kept()).toEqual(["/sac/", "/sac/stations/", "/sac/stations/b/", "/stations/palo-alto/"]);
});

it("keeps four schedules of each region, its places files and its map's two files", async () => {
  const w = worker();
  for (const r of ["", "/sac"]) {
    for (const s of ["a", "b", "c", "d", "e"]) await w.get(`${r}/schedule/${s}.json`);
    for (const f of ["/places/places.json", "/places/stops.json", "/map/network.json", "/map/timetable.json"]) await w.get(r + f);
  }
  const each = ["/map/network.json", "/map/timetable.json", "/places/places.json", "/places/stops.json", "/schedule/b.json", "/schedule/c.json", "/schedule/d.json", "/schedule/e.json"];
  expect(w.kept()).toEqual([...each, ...each.map((p) => `/sac${p}`)].sort());
  w.down();
  expect(await w.get("/sac/map/network.json")).toBe("/sac/map/network.json");
});

it("offline, a page of a region that isn't kept falls back to the region's home, then to the timetable", async () => {
  const w = worker();
  await w.open("/timetable/");
  w.down();
  expect(await w.open("/sac/stations/")).toBe("/timetable/");
  const v = worker();
  for (const p of ["/timetable/", "/sac/"]) await v.open(p);
  v.down();
  expect(await v.open("/sac/stations/")).toBe("/sac/");
  expect(await v.open("/stations/")).toBe("/timetable/");
});

it("takes no other address for a region's", async () => {
  const w = worker();
  expect(await w.get("/sacramento/schedule/a.json")).toBeUndefined();
});
