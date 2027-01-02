import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agencyLabel, matchPlaces, nearestStops, reachOf, type Place, type Stop } from "../src/places/index.ts";

// Place search in a region without a main railway: Sacramento's committed gazetteer, and every station of its network file.
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const places: Place[] = read("../../../apps/web/public/sac/places/places.json").places;
const stops: Stop[] = read("../generated/sac/network.json").systems.flatMap((s: { id: Stop["agency"]; stations: Stop[] }) => s.stations.map(({ id, name, lat, lon }) => ({ id, name, lat, lon, agency: s.id })));
const first = (q: string) => matchPlaces(q, places, 1)[0]!;

describe("Sacramento's places", () => {
  it("finds its landmarks, its airport by code and its ZIP codes", () => {
    expect(first("golden 1")).toMatchObject({ name: "Golden 1 Center", kind: "stadium" });
    expect(first("smf")).toMatchObject({ name: "Sacramento International Airport", kind: "airport" });
    expect(first("95814")).toMatchObject({ kind: "zip" });
  });
  it("has nothing of the Bay's", () => {
    for (const q of ["san francisco", "oakland", "94301", "sfo", "palo alto"]) expect(matchPlaces(q, places), q).toEqual([]);
  });
  it("measures to the region's own stations, nearest first, with no other agency's line", () => {
    const r = reachOf(first("golden 1"), stops);
    expect(r.far).toBe(false);
    expect(r.others).toEqual([]);
    expect(r.near.map((n) => n.stop.id)).toEqual(nearestStops(first("golden 1"), stops).map((n) => n.stop.id));
    expect(r.near[0]!.metres).toBeLessThan(500);
  });
  it("says when even the nearest is far: the airport has no light rail", () => expect(reachOf(first("smf"), stops).far).toBe(true));
});

describe("reachOf with any agencies", () => {
  const here = { lat: 38.58, lon: -121.49 };
  const at = (agency: Stop["agency"], id: string, north: number): Stop => ({ id: `${agency}:${id}`, name: id, agency, lat: here.lat + north, lon: here.lon });
  it("takes the others from the list it is given, in its order, named by the registry", () => {
    const r = reachOf(here, [at("caltrain", "own", 0.05)], [at("sacrt", "a", 0.01), at("muni", "b", 0.02)]);
    expect(r.others.map((l) => [l.agency, l.label])).toEqual([["sacrt", "SacRT light rail"], ["muni", "Muni Metro"]]);
    expect(agencyLabel("sacrt")).toBe("SacRT light rail");
  });
});
