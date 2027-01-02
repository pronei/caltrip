import { describe, expect, it } from "vitest";
import { BUILT_SYSTEMS, OUTSIDE_SYSTEMS, PLANNED_SYSTEMS } from "../src/core/registry.ts";
import { SOURCES, sourceOf } from "../src/core/sources.ts";

describe("the sources", () => {
  it("has exactly one source for every registered system", () => {
    const registered = [...BUILT_SYSTEMS, ...OUTSIDE_SYSTEMS, ...PLANNED_SYSTEMS].map((s) => s.id);
    expect(SOURCES.map((s) => s.system).sort()).toEqual([...registered].sort());
  });
  it("reads every built Bay system from 511, and no other one", () => {
    for (const { id } of BUILT_SYSTEMS) expect(sourceOf(id)?.source.kind, id).toBe("511");
    for (const { id } of [...OUTSIDE_SYSTEMS, ...PLANNED_SYSTEMS]) expect(sourceOf(id)?.source, id).toEqual({ kind: "url", url: expect.stringMatching(/^https:\/\//) });
  });
  it("keeps the regional reader's picks", () => {
    expect(sourceOf("muni")).toMatchObject({ routeTypes: ["0", "900"], shortNames: ["J", "K", "L", "M", "N", "T"] });
    expect(sourceOf("bart")).toMatchObject({ groupBy: "color", source: { feed: "RG", operators: ["BA"] } });
    expect(sourceOf("ferry")).toMatchObject({ timetable: true, name: "long", source: { operators: ["SB", "GF"] } });
    expect(sourceOf("vta")!.skip!.test("Event-Green")).toBe(true);
  });
  it("reads Caltrain from its own feed, as one line", () => {
    expect(sourceOf("caltrain")).toEqual({ system: "caltrain", source: { kind: "511", feed: "CT", operators: ["CT"] }, groupBy: "system" });
  });
  it("picks routes by type for every system but Caltrain, whose feed is all its own", () => {
    expect(SOURCES.filter((s) => !s.routeTypes).map((s) => s.system)).toEqual(["caltrain"]);
  });
  it("tells the two systems in NCTD's one feed apart by route type", () => {
    const [coaster, sprinter] = [sourceOf("coaster")!, sourceOf("sprinter")!];
    expect(sprinter.source).toEqual(coaster.source);
    expect(coaster.routeTypes).toContain("2");
    expect(sprinter.routeTypes).toContain("0");
    expect(coaster.routeTypes!.filter((t) => sprinter.routeTypes!.includes(t))).toEqual([]);
  });
  it("finds nothing for a system it doesn't know", () => expect(sourceOf("none")).toBeUndefined());
});
