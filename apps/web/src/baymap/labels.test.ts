import { describe, expect, it } from "vitest";
import { mapStations } from "../map/server";
import { interchanges } from "./server";
import { connectsTo, SHORT_NAME, stationFeatures, stationSaid } from "./labels";

const STATIONS = mapStations();
const IX = interchanges();
const byId = (fc: ReturnType<typeof stationFeatures>, id: string) => fc.features.find((f) => f.properties.id === id)!.properties;

describe("station labels", () => {
  it("names systems short under a station", () => {
    expect(connectsTo(["muni", "ferry"])).toBe("Muni · Ferry");
    expect(connectsTo(["bart"])).toBe("BART");
    expect(connectsTo([])).toBe("");
    expect(SHORT_NAME.vta).toBe("VTA");
  });
  it("takes no switches: Millbrae's icon is st-x-bart in every band", () => {
    for (const b of ["far", "middle", "near"] as const) expect(byId(stationFeatures(STATIONS, IX, b), "millbrae").icon).toBe("st-x-bart");
    expect(stationFeatures.length).toBe(3);
  });
  it("a plain local stop is st--, with no line under its name", () => {
    const p = byId(stationFeatures(STATIONS, IX, "near"), "hayward-park");
    expect(p.icon).toBe("st--");
    expect(p.sub).toBe("");
    expect(p.rank).toBe(2);
  });
  it("ranks a place to change first, then Express stops, then the rest", () => {
    const fc = stationFeatures(STATIONS, IX, "far");
    expect(byId(fc, "millbrae").rank).toBe(0);
    expect(byId(fc, "palo-alto").rank).toBe(1);
    expect(byId(fc, "san-jose-diridon").sub).toBe("VTA · Rail");
  });
  it("in the far band only Express stops and places to change are named; in middle and near all 30 are", () => {
    const far = stationFeatures(STATIONS, IX, "far").features;
    for (const f of far) expect(f.properties.named).toBe(f.properties.rank < 2);
    expect(far.some((f) => !f.properties.named)).toBe(true);
    for (const b of ["middle", "near"] as const) {
      const fs = stationFeatures(STATIONS, IX, b).features;
      expect(fs).toHaveLength(30);
      expect(fs.every((f) => f.properties.named)).toBe(true);
    }
  });
  it("says a station in full for a screen reader", () => {
    const st = (id: string) => STATIONS.find((s) => s.id === id)!;
    expect(stationSaid(st("millbrae"), ["bart"])).toBe("Millbrae, Express stop, connects to BART");
    expect(stationSaid(st("san-jose-diridon"), ["vta", "rail"])).toBe("San Jose Diridon, Express stop, connects to VTA light rail and regional rail");
    expect(stationSaid(st("hayward-park"), [])).toBe("Hayward Park");
    expect(stationSaid(st("san-francisco"), ["muni", "ferry", "bart"])).toBe("San Francisco, Express stop, connects to Muni Metro, ferries and BART");
  });
});
