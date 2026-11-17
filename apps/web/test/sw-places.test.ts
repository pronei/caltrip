// #101: the service worker keeps /places/places.json and /places/stops.json (network first, the last copy offline),
// so place search works offline after one search. The generated worker runs here against stubbed caches and fetch.
import { describe, expect, it } from "vitest";
import { GET } from "../src/pages/sw.js.ts";

const source = await GET().text();

function worker(network: (path: string) => Promise<Response>) {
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
  new Function("self", "caches", "fetch", "location", source)(self, caches, (r: Request | string) => network(path(typeof r === "string" ? r : r.url)), { origin: "https://caltrip.test" });
  return async (url: string) => {
    let answer: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    handlers.fetch!({ request: { method: "GET", url: `https://caltrip.test${url}`, mode: "cors" }, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    const res = answer ? await answer.catch(() => null) : undefined; // undefined: the worker let the request through
    await Promise.all(waits);
    return res;
  };
}

describe("the service worker and place search", () => {
  for (const file of ["/places/places.json", "/places/stops.json"]) {
    it(`serves ${file} from the last copy when the network is down`, async () => {
      let online = true;
      const get = worker(async () => { if (!online) throw new TypeError("offline"); return new Response('{"places":[]}', { status: 200 }); });
      expect(await (await get(file))!.text()).toBe('{"places":[]}');
      online = false;
      const res = await get(file);
      expect(res?.ok).toBe(true);
      expect(await res!.text()).toBe('{"places":[]}');
    });
  }

  it("prefers the network while it is up", async () => {
    let body = "old";
    const get = worker(async () => new Response(body));
    await get("/places/places.json");
    body = "new";
    expect(await (await get("/places/places.json"))!.text()).toBe("new");
  });

  it("has nothing for a places file it never saw, offline", async () => {
    const get = worker(async () => { throw new TypeError("offline"); });
    expect((await get("/places/places.json"))?.ok ?? false).toBe(false);
  });
});
