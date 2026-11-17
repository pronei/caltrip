import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { caltrainData } from "../src/caltrain.ts";
import { compass, FAR_METRES, fold, groupByReach, haversine, matchPlaces, nearestStops, reachOf, type Place, type Stop } from "../src/places/index.ts";

// The committed gazetteer (tools/map/build-places.mjs) and Caltrain's stations with service: Stanford is event-only
// and has no trains in the feed, so it is no answer to "nearest station".
const places: Place[] = JSON.parse(readFileSync(new URL("../../../apps/web/public/places/places.json", import.meta.url), "utf8")).places;
const served = new Set(caltrainData.trains.flatMap((t) => t.stops.map((s) => s.stationId)));
const stops: Stop[] = caltrainData.stations.filter((s) => served.has(s.id)).map(({ id, name, lat, lon }) => ({ id, name, lat, lon, agency: "caltrain" }));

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
    const same = (far: boolean) => ({ near: reachOf(a, stops).near, far });
    expect(groupByReach([a, b], (p) => same(p === a))).toHaveLength(2);
  });
});
