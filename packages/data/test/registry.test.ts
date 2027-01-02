import { describe, expect, it } from "vitest";
import { BUILT_SYSTEMS, OUTSIDE_SYSTEMS, PLANNED_SYSTEMS, REGIONS, regionById, systemEntry, type SystemEntry } from "../src/core/registry.ts";

const all: readonly SystemEntry[] = [...BUILT_SYSTEMS, ...OUTSIDE_SYSTEMS, ...PLANNED_SYSTEMS];

describe("the registry", () => {
  it("keeps the six built systems, in order, with their names and defaults", () => {
    expect(BUILT_SYSTEMS.map((s) => s.id)).toEqual(["caltrain", "bart", "vta", "muni", "ferry", "rail"]);
    expect(BUILT_SYSTEMS.map((s) => s.name)).toEqual(["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"]);
    expect(BUILT_SYSTEMS.filter((s) => !s.defaultOn).map((s) => s.id)).toEqual(["ferry", "rail"]);
  });
  it("has no system twice and no region naming a system it doesn't know", () => {
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(REGIONS.map((r) => r.id)).size).toBe(REGIONS.length);
    for (const r of REGIONS) for (const id of r.systems) expect(systemEntry(id)?.id, `${r.id}: ${id}`).toBe(id);
  });
  it("finds built and planned systems, and nothing else", () => {
    expect(systemEntry("bart")?.name).toBe("BART");
    expect(systemEntry("sacrt")?.name).toBe("SacRT light rail");
    expect(systemEntry("none")).toBeUndefined();
    expect(regionById("none")).toBeUndefined();
  });
  it("lets a system sit in two regions", () => {
    expect(REGIONS.filter((r) => r.systems.includes("metrolink")).map((r) => r.id)).toEqual(["la", "sd"]);
  });
  it("registers no LA Metro and no bus system", () => {
    for (const id of ["lametro", "metro"]) expect(systemEntry(id), id).toBeUndefined();
    expect(all.filter((s) => s.mode === "bus")).toEqual([]);
  });
  it("says which of a region's systems are built, in the region's order", () => {
    expect(Object.fromEntries(REGIONS.map((r) => [r.id, r.built]))).toEqual({ bay: ["caltrain", "bart", "vta", "muni", "ferry", "rail"], la: [], sd: [], sac: ["sacrt"] });
    for (const r of REGIONS) expect(r.systems.filter((id) => r.built.includes(id)), r.id).toEqual(r.built);
  });
  it("keeps the app's own list the Bay's six, whatever another region has", () => {
    expect(regionById("bay")!.built).toEqual(BUILT_SYSTEMS.map((s) => s.id));
  });
  it("lists outside the Bay exactly the systems some region has built, and none of them as planned", () => {
    const outside = REGIONS.filter((r) => r.id !== "bay").flatMap((r) => r.built);
    expect(OUTSIDE_SYSTEMS.map((s) => s.id)).toEqual([...new Set(outside)]);
    for (const { id } of PLANNED_SYSTEMS) expect(outside, id).not.toContain(id);
  });
  it("keeps the Bay's box", () => expect(regionById("bay")!.bbox).toEqual([-123.1, 36.9, -121.2, 38.3]));
});
