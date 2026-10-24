import { describe, expect, it } from "vitest";
import { measureLine, pointAt, distance } from "../geo";
import { departuresAt } from "./board";
import { connectionsAt, corridor, stations } from "./index";
import { positionsAt } from "./replay";
import { SCENARIO_SECONDS } from "./scenario";

const at557 = positionsAt(SCENARIO_SECONDS);
const find = (train: string) => at557.find((p) => p.train === train)!;

describe("corridor", () => {
  it("has the 30 stations with scheduled service, San Francisco to Gilroy, in order along the line", () => {
    expect(stations).toHaveLength(30);
    expect(stations[0].name).toBe("San Francisco");
    expect(stations.at(-1)!.name).toBe("Gilroy");
    for (let i = 1; i < stations.length; i++) expect(stations[i].measure).toBeGreaterThan(stations[i - 1].measure);
    expect(stations.find((s) => s.id === "stanford")).toBeUndefined();
  });

  it("marks the eleven Express stops", () => {
    expect(stations.filter((s) => s.express).map((s) => s.name)).toEqual([
      "San Francisco", "22nd Street", "South San Francisco", "Millbrae", "San Mateo", "Hillsdale",
      "Redwood City", "Palo Alto", "Mountain View", "Sunnyvale", "San Jose Diridon",
    ]);
  });

  it("puts every station on the line at its measure", () => {
    const line = measureLine(corridor.line);
    expect(line.length).toBeCloseTo(corridor.length, -1);
    for (const s of stations) expect(distance(pointAt(line, s.measure).at, s.at)).toBeLessThan(1);
  });

  it("finds Diridon's connections in the regional GTFS, as the fixture lists them", () => {
    const names = connectionsAt("san-jose-diridon").map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["VTA Light Rail · Green Line", "ACE", "Capitol Corridor", "VTA buses"]));
    const buses = connectionsAt("san-jose-diridon").find((c) => c.name === "VTA buses")!;
    expect(buses.routes).toEqual(expect.arrayContaining(["22", "64A", "64B", "68", "Rapid 500", "Rapid 522", "Rapid 568"]));
  });
});

describe("timetable replay at 5:57 PM (docs/data.md)", () => {
  it("has eleven trains on the line, all labelled illustrative", () => {
    expect(at557.map((p) => p.train).sort()).toEqual(["148", "149", "150", "151", "152", "153", "420", "424", "425", "522", "523"]);
    expect(at557.every((p) => p.provenance === "illustrative")).toBe(true);
  });

  it("puts them where the fixture says", () => {
    expect(find("152")).toMatchObject({ direction: "sb", between: ["san-francisco", "22nd-street"], boarding: false }); // just left SF
    expect(find("150")).toMatchObject({ between: ["hillsdale", "belmont"], boarding: true }); // at Hillsdale
    expect(find("153")).toMatchObject({ direction: "nb", between: ["san-jose-diridon", "santa-clara"], boarding: true }); // boarding at Diridon
    expect(find("425")).toMatchObject({ between: ["sunnyvale", "mountain-view"], boarding: true }); // at Sunnyvale
    expect(find("149")).toMatchObject({ between: ["san-bruno", "south-san-francisco"], boarding: true }); // at San Bruno
    expect(find("420")).toMatchObject({ between: ["santa-clara", "san-jose-diridon"] }); // arriving Diridon
    expect(find("420").fraction).toBeGreaterThan(0.7);
    expect(find("522")).toMatchObject({ between: ["redwood-city", "palo-alto"] }); // approaching Palo Alto
    expect(find("522").fraction).toBeGreaterThan(0.7);
  });

  it("keeps trains to the timetable afterwards: 526 leaves San Francisco at 6:20", () => {
    const t = (h: number, m: number) => h * 3600 + m * 60;
    expect(positionsAt(t(18, 17)).some((p) => p.train === "526")).toBe(false);
    expect(positionsAt(t(18, 19)).find((p) => p.train === "526")).toMatchObject({ between: ["san-francisco", "22nd-street"], boarding: true });
    expect(positionsAt(t(18, 22)).find((p) => p.train === "526")?.boarding).toBe(false);
  });
});

describe("departures", () => {
  it("lists San Jose Diridon northbound as the fixture does, with its illustrative tracks", () => {
    const nb = departuresAt("san-jose-diridon", SCENARIO_SECONDS).filter((d) => d.direction === "nb");
    expect(nb.slice(0, 3).map((d) => [d.departs, d.train, d.status, d.track ?? null, d.trackChangedFrom ?? null])).toEqual([
      ["17:58", "153", "boarding", "4", "2"],
      ["18:22", "527", "scheduled", "3", null],
      ["18:28", "155", "scheduled", null, null],
    ]);
  });

  it("lists San Francisco's next trains: 526, 154 (+4), 428, 156", () => {
    const sf = departuresAt("san-francisco", SCENARIO_SECONDS);
    expect(sf.map((d) => d.train)).toEqual(["526", "154", "428", "156"]);
    expect(sf[0]).toMatchObject({ departs: "18:20", track: "6", destination: "San Jose Diridon" });
    expect(sf[1]).toMatchObject({ departs: "18:25", delayMinutes: 4, track: "4" });
  });
});
