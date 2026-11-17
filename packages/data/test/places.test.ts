import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { caltrainData } from "../src/caltrain.ts";
import { AGENCY_LABEL, compass, FAR_METRES, fold, groupByReach, haversine, matchPlaces, nearestStops, reachOf, type Place, type Stop } from "../src/places/index.ts";

// The committed gazetteer (tools/map/build-places.mjs) and Caltrain's stations with service: Stanford is event-only
// and has no trains in the feed, so it is no answer to "nearest station".
const places: Place[] = JSON.parse(readFileSync(new URL("../../../apps/web/public/places/places.json", import.meta.url), "utf8")).places;
const served = new Set(caltrainData.trains.flatMap((t) => t.stops.map((s) => s.stationId)));
const stops: Stop[] = caltrainData.stations.filter((s) => served.has(s.id)).map(({ id, name, lat, lon }) => ({ id, name, lat, lon, agency: "caltrain" as const }));

const far = (p: Place) => reachOf(p, stops).far;
const first = (q: string) => matchPlaces(q, places, 1)[0];
const nearest = (q: string) => nearestStops(first(q)!, stops).map((n) => n.stop.id);

describe("matchPlaces", () => {
  it("folds case, accents and apostrophes", () => {
    expect(fold("San José’s  Café")).toBe("san joses cafe");
    expect(first("levi's stadium")).toMatchObject({ name: "Levi’s Stadium", kind: "stadium" });
    expect(first("SAN JOSE MINETA")?.name).toBe("San José Mineta International Airport");
  });

  it("finds an airport by its IATA code", () => {
    expect(first("sfo")).toMatchObject({ name: "San Francisco International Airport", kind: "airport" });
    expect(first("SJC")?.kind).toBe("airport");
  });

  it("puts a whole-name match before prefixes, and prefixes before substrings", () => {
    const names = matchPlaces("stanford", places, 5).map((p) => p.name);
    expect(names[0]).toBe("Stanford");
    expect(names.slice(1).every((n) => fold(n).startsWith("stanford"))).toBe(true);
    const sub = matchPlaces("valley fair", places, 5).map((p) => p.name);
    expect(sub.indexOf("Westfield Valley Fair")).toBeGreaterThan(sub.indexOf("Valley Fair Westfield"));
  });

  it("matches only ZIP codes for a five-digit query", () => {
    expect(matchPlaces("94301", places)).toEqual([expect.objectContaining({ name: "94301", kind: "zip" })]);
    expect(matchPlaces("00000", places)).toEqual([]);
  });

  it("also tries the query without words the gazetteer doesn't carry, half a tier lower", () => {
    expect(first("mission district")).toMatchObject({ name: "Mission", kind: "neighbourhood" });
    expect(first("San Mateo, CA")?.name).toBe("San Mateo");
  });

  it("finds the arenas (Protomaps min_zoom 15), and not school tracks or numbered diamonds", () => {
    expect(first("chase center")).toMatchObject({ name: "Chase Center", kind: "stadium" });
    expect(first("sap center")).toMatchObject({ name: "SAP Center", kind: "stadium" });
    expect(first("oakland arena")).toMatchObject({ name: "Oakland Arena", kind: "stadium" });
    expect(matchPlaces("running track", places)).toEqual([]);
    expect(matchPlaces("diamond 2", places)).toEqual([]);
  });

  it("lists no depot or yard as a station, and none of Caltrain's own stations as a place", () => {
    for (const q of ["san francisco bay railroad", "automotive facility", "metro east", "gateway"]) expect(matchPlaces(q, places).filter((p) => p.kind === "station")).toEqual([]);
    expect(matchPlaces("diridon", places)).toEqual([]);
    expect(matchPlaces("lawrence", places).filter((p) => p.kind === "station")).toEqual([]);
    expect(matchPlaces("4th & king", places)).toEqual([]);
  });

  it("has nothing outside the corridor, and no street addresses", () => {
    expect(matchPlaces("sacramento", places)).toEqual([]);
    expect(matchPlaces("napa", places)).toEqual([]);
    expect(matchPlaces("123 Main St", places)).toEqual([]);
    expect(matchPlaces("   ", places)).toEqual([]);
  });

  it("is stable for equal matches: the gazetteer's order breaks ties", () => {
    const twins: Place[] = [
      { name: "Central Park", kind: "park", lat: 37.55, lon: -122.3, city: "San Mateo" },
      { name: "Central Park", kind: "park", lat: 37.35, lon: -121.95, city: "Santa Clara" },
    ];
    expect(matchPlaces("central park", twins).map((p) => p.city)).toEqual(["San Mateo", "Santa Clara"]);
    expect(matchPlaces("central park", [...twins].reverse()).map((p) => p.city)).toEqual(["Santa Clara", "San Mateo"]);
  });
});

describe("nearestStops", () => {
  it("Stanford University → Palo Alto first, then California Avenue", () => {
    expect(nearest("stanford university").slice(0, 2)).toEqual(["palo-alto", "california-avenue"]);
  });

  it("SFO → Millbrae first (the airport's point is 2.5 km from Millbrae, 2.6 km from San Bruno)", () => {
    expect(nearest("sfo").slice(0, 2)).toEqual(["millbrae", "san-bruno"]);
  });

  it("95020 → Gilroy", () => {
    expect(nearest("95020")[0]).toBe("gilroy");
  });

  it("gives metres and the compass point from the place to the stop", () => {
    const [pa] = nearestStops(first("94301")!, stops, 1);
    expect(pa!.stop.id).toBe("palo-alto");
    expect(pa!.metres).toBeGreaterThan(500);
    expect(pa!.metres).toBeLessThan(2000);
    expect(compass({ lat: 37, lon: -122 }, { lat: 37.1, lon: -122 })).toBe("N");
    expect(compass({ lat: 37, lon: -122 }, { lat: 36.9, lon: -122.1 })).toBe("SW");
    expect(haversine({ lat: 37, lon: -122 }, { lat: 38, lon: -122 })).toBeCloseTo(111195, -1);
  });

  it("keeps the stops' order for equal distances, and takes any agency", () => {
    const here = { lat: 37.5, lon: -122.2 };
    const a: Stop = { id: "a", name: "A", lat: 37.51, lon: -122.2, agency: "bart" };
    const b: Stop = { id: "b", name: "B", lat: 37.49, lon: -122.2, agency: "vta" };
    expect(nearestStops(here, [a, b]).map((n) => n.stop.id)).toEqual(["a", "b"]);
    expect(nearestStops(here, [b, a]).map((n) => n.stop.id)).toEqual(["b", "a"]);
    expect(nearestStops(here, [a, b], 1)).toHaveLength(1);
  });
});

describe("far places", () => {
  it("rank below places within reach among equal matches, whatever their kind", () => {
    // Mission Springs is a town 18 miles off; Mission Bay a neighbourhood next to San Francisco. Towns usually come first.
    const names = (f?: (p: Place) => boolean) => matchPlaces("mission", places, 8, f).map((p) => p.name);
    expect(names().indexOf("Mission Springs")).toBeLessThan(names().indexOf("Mission Bay"));
    expect(names(far).indexOf("Mission Bay")).toBeLessThan(names(far).indexOf("Mission Springs"));
  });

  it("never outranks a better tier: an exact name beats a near prefix", () => {
    expect(matchPlaces("mountain view", places, 1, far)[0]).toMatchObject({ name: "Mountain View", kind: "city" });
  });

  it("flags the nearest station past 5 miles as far", () => {
    expect(FAR_METRES).toBeCloseTo(8046.72, 1);
    expect(reachOf(first("stanford")!, stops).far).toBe(false);
    expect(reachOf(first("mountain view")!, stops).far).toBe(false);
    expect(reachOf(first("fremont")!, stops).far).toBe(true);
    expect(reachOf(first("oakland")!, stops).far).toBe(true);
    expect(reachOf(first("santa cruz")!, stops).near).toHaveLength(3);
  });
});

describe("groupByReach", () => {
  it("shares one list among places that reach the same stations, in rank order", () => {
    const found = matchPlaces("stanford", places, 5, far);
    const groups = groupByReach(found, (p) => reachOf(p, stops));
    expect(groups.length).toBeLessThan(found.length);
    const palo = groups.find((g) => g.reach.near[0]!.stop.id === "palo-alto")!;
    expect(palo.places.length).toBeGreaterThan(1);
    expect(palo.places.map((p) => p.name)).toEqual(found.filter((p) => palo.places.includes(p)).map((p) => p.name));
    for (const n of palo.reach.near) {
      const [lo, hi] = palo.metres[n.stop.id]!;
      expect(lo).toBeLessThanOrEqual(hi);
      expect(lo).toBeLessThanOrEqual(n.metres);
    }
  });

  it("keeps places that reach different stations apart, and far apart from near", () => {
    const a = { lat: 37.4419, lon: -122.143 }, b = { lat: 37.7766, lon: -122.3949 };
    expect(groupByReach([a, b], (p) => reachOf(p, stops))).toHaveLength(2);
    expect(groupByReach([a, a], (p) => reachOf(p, stops))).toHaveLength(1);
    const same = (far: boolean) => ({ near: reachOf(a, stops).near, others: [], far });
    expect(groupByReach([a, b], (p) => same(p === a))).toHaveLength(2);
  });
});

// BART and VTA stations. The real ones come from 511's feeds (tools/map/build-stops.mjs → stops.json); these approximate
// stations exist only to test the rule, so no test depends on where a real station is. The twins sit 50 m from a Caltrain station.
const at = (id: string) => caltrainData.stations.find((s) => s.id === id)!;
const twin = (agency: "bart" | "vta", id: string): Stop => ({ id: `${agency}:${id}`, name: at(id).name, agency, lat: at(id).lat + 0.00045, lon: at(id).lon });
const others: Stop[] = [
  { id: "bart:fremont", name: "Fremont", agency: "bart", lat: 37.5574, lon: -121.9764 },
  { id: "bart:union-city", name: "Union City", agency: "bart", lat: 37.5907, lon: -122.0173 },
  { id: "bart:coliseum", name: "Coliseum", agency: "bart", lat: 37.7539, lon: -122.1966 },
  { id: "vta:orchard", name: "Orchard", agency: "vta", lat: 37.3868, lon: -121.9403 },
  { id: "vta:karina", name: "Karina", agency: "vta", lat: 37.3911, lon: -121.9461 },
  twin("bart", "millbrae"),
  twin("vta", "san-jose-diridon"),
];
const lines = (r: ReturnType<typeof reachOf<Stop, Stop>>) => Object.fromEntries(r.others.map((l) => [l.agency, l.near.map((n) => n.stop.id)]));

describe("BART and VTA in reach", () => {
  it("names the agencies in words", () => {
    expect(AGENCY_LABEL).toEqual({ caltrain: "Caltrain", bart: "BART", vta: "VTA light rail" });
  });

  it("Fremont: a BART station nearer than any Caltrain station, labelled BART, and the far note", () => {
    const r = reachOf(first("fremont")!, stops, others);
    expect(r.far).toBe(true);
    expect(r.near).toHaveLength(3);
    expect(lines(r).bart![0]).toBe("bart:fremont");
    expect(r.others.find((l) => l.agency === "bart")).toMatchObject({ label: "BART" });
    expect(r.others.find((l) => l.agency === "bart")!.near[0]!.metres).toBeLessThan(r.near[0]!.metres);
  });

  it("a place by a VTA light-rail station lists it, with at most two per agency", () => {
    const here = { lat: 37.3868 + 0.003, lon: -121.9403 };
    const r = reachOf(here, stops, others);
    expect(r.near[0]!.metres).toBeGreaterThan(nearestStops(here, others)[0]!.metres);
    expect(lines(r).vta).toEqual(["vta:orchard", "vta:karina"]);
    expect(r.others.find((l) => l.agency === "vta")).toMatchObject({ label: "VTA light rail" });
    expect(r.others.every((l) => l.near.length <= 2)).toBe(true);
  });

  it("Palo Alto: Caltrain only, though BART and VTA exist", () => {
    const r = reachOf(first("94301")!, stops, others);
    expect(r.others).toEqual([]);
    expect(r.far).toBe(false);
    expect(r.near[0]!.stop.id).toBe("palo-alto");
  });

  it("lists BART or VTA when the nearest Caltrain station is far, even if they are farther", () => {
    const santaCruz = reachOf(first("santa cruz")!, stops, others);
    expect(santaCruz.far).toBe(true);
    expect(santaCruz.others.map((l) => l.agency)).toEqual(["bart", "vta"]);
  });

  it("does not list a station twice: a BART or VTA station on a Caltrain site is `also` on the Caltrain line", () => {
    const millbrae = reachOf(at("millbrae"), stops, others);
    expect(millbrae.near[0]).toMatchObject({ stop: { id: "millbrae" }, also: [{ agency: "bart", label: "BART" }] });
    expect(lines(millbrae).bart ?? []).not.toContain("bart:millbrae");
    const diridon = reachOf(at("san-jose-diridon"), stops, others);
    expect(diridon.near[0]).toMatchObject({ stop: { id: "san-jose-diridon" }, also: [{ agency: "vta", label: "VTA light rail" }] });
    expect(Object.values(lines(diridon)).flat()).not.toContain("vta:san-jose-diridon");
  });

  it("with no other stops it is the Caltrain answer, as before", () => {
    const r = reachOf(first("stanford university")!, stops);
    expect(r.others).toEqual([]);
    expect(r.near.map((n) => n.stop.id)).toEqual(nearestStops(first("stanford university")!, stops, 3).map((n) => n.stop.id));
  });

  it("groups places that list the same stations, others included", () => {
    const here = { lat: 37.5485, lon: -121.9886 };
    const g = groupByReach([here, { ...here, lat: here.lat + 0.0005 }], (p) => reachOf(p, stops, others));
    expect(g).toHaveLength(1);
    expect(g[0]!.metres["bart:fremont"]).toBeDefined();
  });
});

// Once the workflow has built stops.json from 511's feeds, the same questions against the real stations.
const stopsFile = new URL("../../../apps/web/public/places/stops.json", import.meta.url);
describe.skipIf(!existsSync(stopsFile))("the committed stops.json (from 511's BART and VTA feeds)", () => {
  const real: Stop[] = existsSync(stopsFile) ? JSON.parse(readFileSync(stopsFile, "utf8")).stops : [];
  it("Fremont → a BART station nearer than any Caltrain station", () => {
    const r = reachOf(first("fremont")!, stops, real);
    const bart = r.others.find((l) => l.agency === "bart")!;
    expect(bart.near[0]!.metres).toBeLessThan(r.near[0]!.metres);
  });
  it("a place in North San José → VTA light rail", () => {
    const r = reachOf({ lat: 37.3868, lon: -121.9403 }, stops, real);
    expect(r.others.map((l) => l.agency)).toContain("vta");
  });
  it("Palo Alto → Caltrain only", () => {
    expect(reachOf(first("94301")!, stops, real).others).toEqual([]);
  });
});
