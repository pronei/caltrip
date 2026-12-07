import { SYSTEMS, type StationRank, type SystemId } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { mapStations } from "../map/server";
import { ZOOM } from "./camera";
import { interchanges, pageNetwork } from "./server";
import { ALWAYS, connectsTo, SHORT_NAME, SHOW_FROM, showsAt, SOLO_SPACING_PX, soloRow, stageOf, stationFeatures, stationSaid, THRESHOLDS } from "./labels";

const STATIONS = mapStations();
const IX = interchanges();
const RANK = new Map(pageNetwork().stations.map((s) => [s.id, s.rank]));
const rankOf = (id: string) => RANK.get(id);
const at = (zoom: number) => stationFeatures(STATIONS, IX, rankOf, zoom);
const byId = (fc: ReturnType<typeof stationFeatures>, id: string) => fc.features.find((f) => f.properties.id === id)!.properties;
/** Zoom 8 to 15 in steps of 0.1, without float drift. */
const WALK = Array.from({ length: Math.round((ZOOM.max - ZOOM.min) * 10) + 1 }, (_, i) => Math.round((ZOOM.min + i / 10) * 10) / 10);
const RANKS: StationRank[] = [0, 1, 2];

describe("what shows at each zoom (SHOW_FROM)", () => {
  it("is the brief's table: Caltrain one step ahead of the others", () => {
    expect(SHOW_FROM).toEqual({
      caltrain: { mark: [ALWAYS, ALWAYS, 9.5], name: [ALWAYS, 9.5, 11] },
      other: { mark: [9.5, 11, 12], name: [10.6, 12, 13] },
    });
    expect(ALWAYS).toBe(ZOOM.min);
  });
  it("only ever adds as the zoom grows, for every system, rank and switch state, from 8 to 15 in steps of 0.1", () => {
    for (const solo of [null, ...SYSTEMS] as (SystemId | null)[]) {
      for (const system of SYSTEMS) {
        for (const rank of RANKS) {
          for (const what of ["mark", "name"] as const) {
            let shown = false;
            for (const z of WALK) {
              const now = showsAt(what, system, rank, z, solo);
              expect(!shown || now, `${what} of a ${system} rank ${rank} (solo ${solo}) went at ${z}`).toBe(true);
              shown = now;
            }
            expect(shown, `${what} of a ${system} rank ${rank} never shows`).toBe(true);
          }
        }
      }
    }
  });
  it("never names a station before its mark is drawn, and a lower rank never shows later than a higher one", () => {
    for (const solo of [null, ...SYSTEMS] as (SystemId | null)[])
      for (const system of SYSTEMS)
        for (const z of WALK)
          for (const rank of RANKS) {
            if (showsAt("name", system, rank, z, solo)) expect(showsAt("mark", system, rank, z, solo)).toBe(true);
            if (rank > 0) for (const what of ["mark", "name"] as const) if (showsAt(what, system, rank, z, solo)) expect(showsAt(what, system, (rank - 1) as StationRank, z, solo)).toBe(true);
          }
  });
  it("treats the one system on as Caltrain: its rank 0 and 1 marks from the start", () => {
    expect(showsAt("mark", "bart", 1, ZOOM.min, "bart")).toBe(true);
    expect(showsAt("mark", "bart", 2, ZOOM.min, "bart")).toBe(false);
    expect(showsAt("mark", "bart", 0, ZOOM.min, null)).toBe(false);
    expect(showsAt("mark", "bart", 0, ZOOM.min, "vta")).toBe(false);
  });
  it("other systems' stops: none at 9, rank 0 at 10, ranks 0 and 1 at 11.5, all at 13; names one step later", () => {
    const shown = (what: "mark" | "name", z: number) => RANKS.filter((r) => showsAt(what, "bart", r, z, null));
    expect([9, 10, 11.5, 13].map((z) => shown("mark", z))).toEqual([[], [0], [0, 1], [0, 1, 2]]);
    expect([10, 11, 12.5, 14].map((z) => shown("name", z))).toEqual([[], [0], [0, 1], [0, 1, 2]]);
  });
  it("changes stage only at a threshold", () => {
    expect(THRESHOLDS).toEqual([9.5, 10.6, 11, 12, 13]);
    expect([8, 9.49, 9.5, 10.59, 10.6, 12.99, 13, 15].map((z) => stageOf(z))).toEqual([0, 0, 1, 1, 2, 4, 5, 5]);
  });
});

describe("one system on alone: its stations by how far apart its stops are (soloRow)", () => {
  const SPACING = pageNetwork().spacing;
  it("every system with lines has a spacing, and Muni's stops are the closest together", () => {
    for (const id of SYSTEMS) expect(SPACING[id], id).toBeGreaterThan(100);
    expect(Math.min(...Object.values(SPACING))).toBe(SPACING.muni);
  });
  it("rank 0 always; rank 1 where the stops are 24 px apart, rank 2 at 40; names at 40 and 80", () => {
    expect(SOLO_SPACING_PX).toEqual({ mark: [0, 24, 40], name: [0, 40, 80] });
    // 431 m between Muni's stops: 24 px at zoom 11.8, 40 px at 12.5, 80 px at 13.5.
    expect(soloRow(431)).toEqual({ mark: [ALWAYS, 11.8, 12.5], name: [ALWAYS, 12.5, 13.5] });
    // BART's are kilometres apart: nearly all of it from the start.
    expect(soloRow(2907)).toEqual({ mark: [ALWAYS, 9, 9.7], name: [ALWAYS, 9.7, 10.7] });
    // Ferries: everything at once. Stops closer than any real system's still show by zoom 13, named by 14.
    expect(soloRow(11_000).mark).toEqual([ALWAYS, ALWAYS, ALWAYS]);
    expect(soloRow(20)).toEqual({ mark: [ALWAYS, 13, 13], name: [ALWAYS, 14, 14] });
  });
  it("only ever adds, never names before the mark, and a lower rank never shows later, for every system's row", () => {
    for (const system of SYSTEMS) {
      const row = soloRow(SPACING[system]!);
      for (const what of ["mark", "name"] as const) {
        for (const rank of RANKS) {
          let shown = false;
          for (const z of WALK) {
            const now = showsAt(what, system, rank, z, system, row);
            expect(!shown || now).toBe(true);
            shown = now;
            if (now && what === "name") expect(showsAt("mark", system, rank, z, system, row)).toBe(true);
            if (now && rank > 0) expect(showsAt(what, system, (rank - 1) as StationRank, z, system, row)).toBe(true);
          }
          expect(shown, `${what} of a ${system} rank ${rank} never shows`).toBe(true);
        }
      }
    }
  });
  it("Caltrain keeps its own row whatever is passed, and a system that isn't the one on keeps the others'", () => {
    const row = soloRow(431);
    expect(showsAt("mark", "caltrain", 1, ZOOM.min, "caltrain", row)).toBe(true);
    expect(showsAt("mark", "bart", 0, ZOOM.min, "muni", row)).toBe(false);
    expect(showsAt("mark", "muni", 1, 11.7, "muni", row)).toBe(false);
    expect(showsAt("mark", "muni", 1, 11.8, "muni", row)).toBe(true);
  });
  it("the stage counts the solo row's thresholds too", () => {
    const row = soloRow(431);
    expect(stageOf(11.7, row) + 1).toBe(stageOf(11.8, row));
    expect(stageOf(12.4, row) + 2).toBe(stageOf(12.5, row));
  });
});

describe("station labels", () => {
  it("names systems short under a station", () => {
    expect(connectsTo(["muni", "ferry"])).toBe("Muni · Ferry");
    expect(connectsTo(["bart"])).toBe("BART");
    expect(connectsTo([])).toBe("");
    expect(SHORT_NAME.vta).toBe("VTA");
  });
  it("takes no switches: Millbrae's icon is st-x-bart at every zoom", () => {
    for (const z of [ZOOM.min, 11, ZOOM.max]) expect(byId(at(z), "millbrae").icon).toBe("st-x-bart");
  });
  it("a plain local stop is st--, with no line under its name, rank 2", () => {
    const p = byId(at(ZOOM.max), "hayward-park");
    expect(p.icon).toBe("st--");
    expect(p.sub).toBe("");
    expect(p.rank).toBe(2);
  });
  it("takes its rank from the network file: a place to change or a line's end first, then Express stops, then the rest", () => {
    const fc = at(ZOOM.max);
    expect(byId(fc, "millbrae").rank).toBe(0);
    expect(byId(fc, "gilroy").rank).toBe(0);
    expect(byId(fc, "palo-alto").rank).toBe(1);
    expect(byId(fc, "san-jose-diridon").sub).toBe("VTA · Rail");
  });
  it("without a rank in the file, ranks as before: a place to change, then Express, then the rest", () => {
    const fc = stationFeatures(STATIONS, IX, () => undefined, ZOOM.max);
    expect([byId(fc, "millbrae").rank, byId(fc, "gilroy").rank, byId(fc, "palo-alto").rank, byId(fc, "hayward-park").rank]).toEqual([0, 2, 1, 2]);
  });
  it("draws ranks 0 and 1 from the start and names rank 0; every mark from 9.5; every name from 11", () => {
    const far = at(ZOOM.min).features;
    expect(far.length).toBeGreaterThan(10);
    for (const f of far) expect([f.properties.rank < 2, f.properties.named]).toEqual([true, f.properties.rank === 0]);
    expect(at(9.5).features).toHaveLength(30);
    expect(at(9.5).features.filter((f) => f.properties.named).every((f) => f.properties.rank < 2)).toBe(true);
    expect(at(11).features.every((f) => f.properties.named)).toBe(true);
  });
  it("says a station in full for a screen reader", () => {
    const st = (id: string) => STATIONS.find((s) => s.id === id)!;
    expect(stationSaid(st("millbrae"), ["bart"])).toBe("Millbrae, Express stop, connects to BART");
    expect(stationSaid(st("san-jose-diridon"), ["vta", "rail"])).toBe("San Jose Diridon, Express stop, connects to VTA light rail and regional rail");
    expect(stationSaid(st("hayward-park"), [])).toBe("Hayward Park");
    expect(stationSaid(st("san-francisco"), ["muni", "ferry", "bart"])).toBe("San Francisco, Express stop, connects to Muni Metro, ferries and BART");
  });
});
