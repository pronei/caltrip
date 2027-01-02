import { REGIONS } from "@caltrip/data/core";
import sacFile from "@caltrip/data/generated/sac/network.json";
import { SYSTEMS } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { feedDates } from "./feed-dates";
import { COMING, listedRegions, regionAt, regionHref, SITE_REGIONS, siteRegion, systemPages, within } from "./region";
import { lineEnds, regionNetwork, regionSources } from "./region-network";
import { endName } from "./stationsList";

const bay = regionAt("/"), sac = regionAt("/sac/");
// A FIXTURE: no such region. Two systems and no main railway, and one of them (SacRT's) in a second region as well.
const madeUp = siteRegion(
  { id: "xx", name: "Made-up", bbox: [0, 0, 1, 1], systems: ["sacrt", "vta", "sprinter"], built: ["sacrt", "vta"] },
  { main: null, timed: ["sacrt"], screens: ["now", "stations"], has: { live: false, search: false, linesView: false }, listed: true },
);
const regions = [...SITE_REGIONS, madeUp];

describe("the region object", () => {
  it("is made for every region with a system built, and only those", () => {
    expect(SITE_REGIONS.map((r) => r.id)).toEqual(REGIONS.filter((r) => r.built.length).map((r) => r.id));
    expect(COMING).toEqual(["Los Angeles", "San Diego"]);
  });
  it("leaves the Bay at the root with its six systems, Caltrain its main railway", () => {
    expect(bay).toMatchObject({ name: "Bay Area", prefix: "", main: "caltrain", listed: true });
    expect(bay.systems).toEqual([...SYSTEMS]);
    expect(bay.files).toEqual({ network: "/map/network.json", timetable: "/map/timetable.json", schedule: "/schedule/", places: "/places/" });
  });
  it("puts Sacramento under its id, with SacRT, no main railway, and unlisted", () => {
    expect(sac).toMatchObject({ name: "Sacramento", prefix: "/sac", main: null, systems: ["sacrt"], screens: ["now", "stations", "map"], listed: false });
    expect(Object.values(sac.files).every((f) => f.startsWith("/sac/"))).toBe(true);
  });
  it("takes a region's systems from what is built, in its order", () => expect(madeUp.systems).toEqual(["sacrt", "vta"]));
  it("is plain data, so an island can have it as a prop", () => {
    for (const r of regions) expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});

describe("addresses", () => {
  it("finds the region an address is in, the root's when it is in no other", () => {
    for (const p of ["/sac", "/sac/", "/sac/stations/sacrt:sunrise/"]) expect(regionAt(p).id, p).toBe("sac");
    for (const p of ["/", "/map/", "/sacramento/", "/stations/", "/404"]) expect(regionAt(p).id, p).toBe("bay");
    expect(regionAt("/xx/map/", regions).id).toBe("xx");
  });
  it("reads an address as it is inside its region", () => {
    expect(["/sac", "/sac/", "/sac/map/lines/"].map((p) => within(sac, p))).toEqual(["/", "/", "/map/lines/"]);
    expect(within(bay, "/map/")).toBe("/map/");
  });
  it("names the root's region on a link from another, since a bare / can send a rider on", () => {
    expect(regionHref(bay, sac)).toBe("/?region=bay");
    expect(regionHref(bay, bay)).toBe("/");
    expect([regionHref(sac, bay), regionHref(sac, sac)]).toEqual(["/sac/", "/sac/"]);
  });
  it("offers only the listed regions", () => {
    expect(listedRegions().map((r) => r.id)).toEqual(["bay"]);
    expect(listedRegions(regions).map((r) => r.id)).toEqual(["bay", "xx"]);
  });
  it("gives each system a page once: a region's home is its first system's, and the root's home is its own", () => {
    const pages = systemPages(regions).map((p) => `${p.region.prefix}/${p.path} ${p.system}`);
    expect(pages).toEqual([
      "/systems/bart bart", "/systems/vta vta", "/systems/muni muni", "/systems/ferry ferry", "/systems/rail rail",
      "/sac/ sacrt",
      "/xx/ sacrt", "/xx/systems/vta vta",
    ]);
  });
});

describe("a region's network", () => {
  // Counted from the file, so the weekly refresh can change it without changing this.
  it("is Sacramento's own file, every line and station of it, and nothing of the Bay's", () => {
    const net = regionNetwork(sac), [file] = sacFile.systems;
    expect(net.lines.map((l) => l.id)).toEqual(file!.lines.map((l) => l.id));
    expect(net.stations.map((s) => s.id)).toEqual(file!.stations.map((s) => s.id));
    expect(new Set(net.stations.map((s) => s.system))).toEqual(new Set(["sacrt"]));
    expect(net.empty).toEqual([]);
  });
  it("is the Bay's for the region at the root", () => expect(new Set(regionNetwork(bay).lines.map((l) => l.system))).toEqual(new Set(SYSTEMS)));
  it("says where each line's trains end, where the file does", () => {
    const names = regionNetwork(sac).stations.map((s) => endName(s.name));
    expect([...lineEnds(sac).keys()]).toEqual(sacFile.systems[0]!.lines.map((l) => l.id));
    for (const words of lineEnds(sac).values()) for (const end of words.split(" to ")) expect(names).toContain(end);
    expect(lineEnds(bay).size).toBe(0);
  });
  it("names the feed it was built from and its dates", () => {
    expect(regionSources(sac)).toEqual([expect.objectContaining({ system: "sacrt", agency: "Sacramento Regional Transit" })]);
    expect(regionSources(bay)).toEqual([]);
  });
});

it("writes a schedule's dates, with both years when they differ", () => {
  expect(feedDates("20270103", "20270403")).toBe("January 3 to April 3, 2027");
  expect(feedDates("20261220", "20270403")).toBe("December 20, 2026 to April 3, 2027");
});
