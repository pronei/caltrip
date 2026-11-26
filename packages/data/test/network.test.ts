import { describe, expect, it } from "vitest";
import network from "../generated/network.json";
import { interchangesOf, lineById, SYSTEMS, SYSTEM_DEFAULT_ON, SYSTEM_NAME, type Network } from "../src/network/index.ts";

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
});
