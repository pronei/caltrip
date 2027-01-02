import { describe, expect, expectTypeOf, it } from "vitest";
import network from "../generated/network.json";
import { interchangesOf, lineById, SYSTEMS, SYSTEM_DEFAULT_ON, SYSTEM_NAME, type LngLat, type Network, type NetworkLine, type NetworkStation, type NetworkSystem, type NetworkTrip, type StationRank, type SystemId } from "../src/network/index.ts";

const tiny: Network = {
  about: { feed: "RG", version: "t", built: "2026-11-24T00:00:00Z", weekday: "20261125", saturday: "20261128" },
  systems: [{ id: "bart", operators: ["BA"], stations: [], lines: [{ id: "bart:red", name: "Red", color: "#ff0000", routeIds: ["BA:Red-N", "BA:Red-S"], shape: [[-122.4, 37.6], [-122.39, 37.61]], lengthM: 1420, stops: [] }] }],
  interchanges: { millbrae: ["bart"] },
};

describe("network", () => {
  it("names six systems, with ferries and regional rail off at first", () => {
    expect(SYSTEMS).toEqual(["caltrain", "bart", "vta", "muni", "ferry", "rail"]);
    expect(SYSTEMS.filter((s) => !SYSTEM_DEFAULT_ON[s])).toEqual(["ferry", "rail"]);
    expect(SYSTEM_NAME.vta).toBe("VTA light rail");
  });
  it("finds a line and a station's connections", () => {
    expect(lineById(tiny, "bart:red")?.name).toBe("Red");
    expect(lineById(tiny, "bart:none")).toBeUndefined();
    expect(interchangesOf(tiny, "millbrae")).toEqual(["bart"]);
    expect(interchangesOf(tiny, "palo-alto")).toEqual([]);
  });
});

describe("the committed network", () => {
  it("has the systems riders change to", () => {
    const n = network as unknown as Network;
    for (const id of ["caltrain", "bart", "vta", "muni"] as const) expect(n.systems.find((s) => s.id === id)!.lines.length).toBeGreaterThan(0);
    expect(interchangesOf(n, "millbrae")).toContain("bart");
    expect(interchangesOf(n, "san-jose-diridon")).toContain("vta");
    expect(interchangesOf(n, "mountain-view")).toContain("vta");
    expect(lineById(n, "caltrain")!.stops).toHaveLength(30);
  });
  it("ranks every station, the prominent Caltrain ones first, and every system at each rank it can have", () => {
    const n = network as unknown as Network;
    const ct = n.systems.find((s) => s.id === "caltrain")!;
    const rank = (id: string) => ct.stations.find((s) => s.id === id)!.rank;
    for (const id of ["millbrae", "san-francisco", "san-jose-diridon"]) expect(rank(id), id).toBe(0);
    expect([0, 1]).toContain(rank("palo-alto"));
    for (const s of n.systems) for (const x of s.stations) expect([0, 1, 2], x.id).toContain(x.rank);
    // Caltrain, BART, VTA and Muni have places to change, stops on two lines (or Express) and quiet ones, whatever the
    // week. Ferries and regional rail always have their ends at 0; whether they have a 1 or a 2 is the week's data
    // (this week's busiest ferry terminals are all ends already, so ferries have no 1), so a refresh can't fail on it.
    for (const s of n.systems) {
      const has = new Set(s.stations.map((x) => x.rank));
      expect(has.has(0), s.id).toBe(true);
      if (["caltrain", "bart", "vta", "muni"].includes(s.id)) expect([...has].sort(), s.id).toEqual([0, 1, 2]);
    }
  });
  it("the committed files still fit the types, key for key", () => {
    const n = network as unknown as Network;
    expect(Object.keys(n.systems[1]!.lines[0]!).sort()).toEqual(["color", "id", "lengthM", "name", "routeIds", "shape", "stops"]);
    expect(Object.keys(n.systems[1]!.stations[0]!).sort()).toEqual(["id", "lat", "lon", "name", "rank", "stopIds"]);
  });
});

/** One flat object type, so a view written as an intersection compares with a literal one key by key. */
type Flat<T> = { [K in keyof T]: T[K] };

// The JSON's shapes written out: a change to a core type that would reach the network's files fails `tsc` here.
interface LineShape { id: string; name: string; color: string; routeIds: string[]; shape: LngLat[]; lengthM: number; stops: { station: string; alongM: number }[] }
interface StationShape { id: string; name: string; lon: number; lat: number; rank: StationRank; stopIds: string[] }
interface SystemShape { id: SystemId; operators: string[]; lines: LineShape[]; stations: StationShape[] }
interface TripShape { id: string; system: SystemId; line: string; days: ("weekday" | "saturday" | "sunday")[]; stops: [station: string, time: string][] }

describe("the network's types, as views of the core (checked by tsc)", () => {
  it("leaves the core's own fields out, and every station has a rank", () => {
    expectTypeOf<NetworkLine>().not.toHaveProperty("routes");
    expectTypeOf<NetworkLine>().not.toHaveProperty("directions");
    expectTypeOf<NetworkStation["rank"]>().toEqualTypeOf<StationRank>();
    expectTypeOf<{ rank?: StationRank }>().not.toExtend<Pick<NetworkStation, "rank">>();
  });
  it("has the JSON's fields, types and optionality exactly", () => {
    expectTypeOf<Flat<NetworkLine>>().toEqualTypeOf<Flat<LineShape>>();
    expectTypeOf<Flat<NetworkStation>>().toEqualTypeOf<Flat<StationShape>>();
    expectTypeOf<Flat<NetworkTrip>>().toEqualTypeOf<Flat<TripShape>>();
    // A system nests the line and station views, which the two checks above hold to their shapes.
    expectTypeOf<keyof NetworkSystem>().toEqualTypeOf<keyof SystemShape>();
    expectTypeOf<NetworkSystem>().toExtend<SystemShape>();
    expectTypeOf<SystemShape>().toExtend<NetworkSystem>();
  });
});
