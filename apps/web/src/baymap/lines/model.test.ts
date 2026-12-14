import rawNetwork from "@caltrip/data/generated/network.json";
import { changesOf as diagramChangesOf, layout } from "@caltrip/data/diagram";
import { SYSTEM_DEFAULT_ON, SYSTEMS, type Network, type SystemId } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { changesOf as baymapChangesOf, pageNetwork } from "../server";
import {
  buildDiagram,
  buildOffsetSegments,
  CELL,
  defaultDrawn,
  LANE_GAP,
  pointAt,
  SCALE,
  SIZES,
  soloSystem,
  stationXY,
} from "./model";
import { diagramModel } from "./server";

const network = rawNetwork as unknown as Network;

describe("diagramModel and buildDiagram", () => {
  it("builds a serialisable 1360×1440 model from the committed layout and PageNetwork", () => {
    const m = diagramModel();
    expect(m.width).toBe(170 * CELL);
    expect(m.height).toBe(180 * CELL);
    expect(SIZES).toEqual(["network", "lines", "stops"]);
    expect(SCALE).toEqual({ network: 0.5, lines: 1, stops: 2 });
    expect(m.stations).toHaveLength(285);
    expect(m.omitted).toHaveLength(12);
    expect(m.lines).toHaveLength(31);
    expect(m.joins).toHaveLength(15);
    expect(m.ties).toHaveLength(4);
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
    // Pure rebuild matches the memoised server helper.
    expect(buildDiagram(layout, pageNetwork())).toEqual(m);
  });

  it("defaultDrawn contains exactly the lines of SYSTEM_DEFAULT_ON systems", () => {
    const m = diagramModel();
    const def = defaultDrawn(m);
    const expected = new Set(m.lines.filter((l) => SYSTEM_DEFAULT_ON[l.system]).map((l) => l.id));
    expect(def).toEqual(expected);
    expect(def.has("caltrain")).toBe(true);
    expect(def.has("bart:blue")).toBe(true);
    expect(def.has("vta:orange-line")).toBe(true);
    expect(def.has("muni:n")).toBe(true);
    expect(def.has("ferry:ssf")).toBe(false);
    expect(def.has("rail:ace")).toBe(false);
  });

  it("stationXY returns coordinates for placed stations and null for unknown or omitted ones", () => {
    const m = diagramModel();
    const sf = stationXY(m, "san-francisco");
    expect(sf).toEqual({ x: layout.stations["san-francisco"]!.at[0] * CELL, y: layout.stations["san-francisco"]!.at[1] * CELL });
    expect(stationXY(m, "does-not-exist")).toBeNull();
    expect(stationXY(m, m.omitted[0]!)).toBeNull();
  });

  it("Caltrain is one straight vertical run of 30 stops with San Francisco first and Gilroy last", () => {
    const m = diagramModel();
    const caltrain = m.lines.find((l) => l.id === "caltrain")!;
    expect(caltrain).toBeDefined();
    expect(caltrain.stops).toHaveLength(30);
    expect(m.stations[caltrain.stops[0]!.station]!.id).toBe("san-francisco");
    expect(m.stations[caltrain.stops[caltrain.stops.length - 1]!.station]!.id).toBe("gilroy");
    const spineX = m.stations[caltrain.stops[0]!.station]!.x;
    for (let i = 0; i < caltrain.stops.length; i++) {
      const st = m.stations[caltrain.stops[i]!.station]!;
      expect(st.x).toBe(spineX);
      if (i > 0) {
        const prev = m.stations[caltrain.stops[i - 1]!.station]!;
        expect(st.y).toBeGreaterThan(prev.y);
      }
    }
    for (const [px] of caltrain.points) {
      expect(px).toBe(spineX);
    }
  });
});

describe("connections and Bay pane parity", () => {
  it("diagram check.mjs changesOf agrees exactly with baymap/server.ts changesOf over network.json", () => {
    const fromDiagram = diagramChangesOf(network);
    const fromServer = baymapChangesOf(network);
    expect([...fromDiagram.keys()].sort()).toEqual([...fromServer.keys()].sort());
    for (const [id, systems] of fromServer) {
      expect(fromDiagram.get(id), id).toEqual(systems);
    }
  });

  it("every Caltrain interchange listed in the Bay pane is a join or a tie on the diagram", () => {
    const m = diagramModel();
    const pn = pageNetwork();
    const stationById = new Map(m.stations.map((st, idx) => [st.id, { st, idx }]));
    const connectedSystems = new Map<string, Set<SystemId>>();
    const addConn = (id: string, sys: SystemId) => {
      let set = connectedSystems.get(id);
      if (!set) {
        set = new Set();
        connectedSystems.set(id, set);
      }
      set.add(sys);
    };

    for (const group of m.joins) {
      for (const a of group) {
        for (const b of group) {
          if (a !== b) addConn(m.stations[a]!.id, m.stations[b]!.system);
        }
      }
    }
    for (const tie of m.ties) {
      const [a, b] = tie.stations;
      addConn(m.stations[a]!.id, m.stations[b]!.system);
      addConn(m.stations[b]!.id, m.stations[a]!.system);
    }

    // Every Caltrain station in Bay pane's interchanges has every listed system connected via a join or tie.
    const caltrainInterchanges = Object.entries(pn.interchanges);
    expect(caltrainInterchanges.length).toBeGreaterThanOrEqual(8);
    for (const [id, systems] of caltrainInterchanges) {
      const entry = stationById.get(id);
      expect(entry, `missing Caltrain interchange ${id}`).toBeDefined();
      expect(entry!.st.join !== undefined || entry!.st.tie !== undefined, `${id} has neither join nor tie`).toBe(true);
      const got = connectedSystems.get(id) ?? new Set();
      for (const sys of systems) {
        expect(got.has(sys), `${id} missing join/tie to ${sys}`).toBe(true);
      }
    }
  });
});

/** True when two offset segments are parallel, within 1.5 u laterally, and overlap by > 2 u along their run. */
function segmentsOverlap(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return false;
  const ux = dx / len;
  const uy = dy / len;
  const d2x = d[0] - c[0];
  const d2y = d[1] - c[1];
  const len2 = Math.hypot(d2x, d2y);
  if (len2 < 1e-3) return false;
  if (Math.abs((d2x * uy - d2y * ux) / len2) > 0.03) return false;
  const distC = Math.abs((c[0] - a[0]) * uy - (c[1] - a[1]) * ux);
  const distD = Math.abs((d[0] - a[0]) * uy - (d[1] - a[1]) * ux);
  if (distC > 1.5 || distD > 1.5) return false;
  const tc = (c[0] - a[0]) * ux + (c[1] - a[1]) * uy;
  const td = (d[0] - a[0]) * ux + (d[1] - a[1]) * uy;
  const lo = Math.max(0, Math.min(tc, td));
  const hi = Math.min(len, Math.max(tc, td));
  return hi - lo > 2.0;
}

describe("solo system rendering keeps lines apart", () => {
  it.each(SYSTEMS)("with %s on alone, no two lines overlap on any segment", (sys) => {
    const m = diagramModel();
    const sysLines = m.lines.filter((l) => l.system === sys);
    const drawn = new Set(sysLines.map((l) => l.id));
    expect(soloSystem(m, drawn)).toBe(sys);
    const segsByLine = sysLines.map((l) => ({
      id: l.id,
      segs: buildOffsetSegments(m, l, drawn, false),
    }));
    const overlaps: string[] = [];
    for (let i = 0; i < segsByLine.length; i++) {
      for (let j = i + 1; j < segsByLine.length; j++) {
        for (const s1 of segsByLine[i]!.segs) {
          for (const s2 of segsByLine[j]!.segs) {
            if (segmentsOverlap(s1.start, s1.end, s2.start, s2.end)) {
              overlaps.push(`${segsByLine[i]!.id} <-> ${segsByLine[j]!.id}`);
              break;
            }
          }
        }
      }
    }
    expect(overlaps).toEqual([]);
  });
});

describe("pointAt", () => {
  it("returns null when the line is not drawn or unknown", () => {
    const m = diagramModel();
    const def = defaultDrawn(m);
    expect(pointAt(m, "ferry:ssf", 50, { drawn: def, size: "lines" })).toBeNull();
    expect(pointAt(m, "no:such-line", 50, { drawn: def, size: "lines" })).toBeNull();
  });

  it("places a point along a straight line with its tangent angle", () => {
    const m = diagramModel();
    const def = defaultDrawn(m);
    const sf = stationXY(m, "san-francisco")!;
    const p = pointAt(m, "caltrain", 100, { drawn: def, size: "lines" })!;
    expect(p.x).toBeCloseTo(sf.x, 3);
    expect(p.y).toBeCloseTo(sf.y + 100, 3);
    expect(p.angle).toBeCloseTo(Math.PI / 2, 3);
  });

  it("curves smoothly around a rounded bend rather than snapping to the sharp miter vertex", () => {
    const m = diagramModel();
    const def = defaultDrawn(m);
    // BART Red bends 90° at [46, 34] (from vertical north up col 46 to horizontal east along row 34).
    const red = m.lines.find((l) => l.id === "bart:red")!;
    const segs = buildOffsetSegments(m, red, def, false);
    const bendIdx = segs.findIndex((seg, i) => i + 1 < segs.length && Math.abs(seg.ux * segs[i + 1]!.uy - seg.uy * segs[i + 1]!.ux) > 0.5);
    expect(bendIdx).toBeGreaterThanOrEqual(0);
    const seg = segs[bendIdx]!;
    const next = segs[bendIdx + 1]!;
    // Sample right at the corner distance `seg.s1`.
    const p = pointAt(m, "bart:red", seg.s1, { drawn: def, size: "lines" })!;
    // Must lie strictly inside the rounded corner (not on the sharp vertex `seg.end`).
    const distFromCorner = Math.hypot(p.x - seg.end[0], p.y - seg.end[1]);
    expect(distFromCorner).toBeGreaterThan(1);
    expect(distFromCorner).toBeLessThan(10);
    // Tangent at t = 0.5 is midway between incoming and outgoing leg angles.
    const inAngle = Math.atan2(seg.uy, seg.ux);
    const outAngle = Math.atan2(next.uy, next.ux);
    const midDirX = Math.cos(inAngle) + Math.cos(outAngle);
    const midDirY = Math.sin(inAngle) + Math.sin(outAngle);
    expect(p.angle).toBeCloseTo(Math.atan2(midDirY, midDirX), 2);
  });

  it("offsets parallel lines by LANE_GAP in a bundle and closes lanes up when a neighbour is switched off", () => {
    const m = diagramModel();
    const def = defaultDrawn(m);
    // Midpoint between Powell and Montgomery on Market St (row 34, 4-line BART bundle: red, yellow, blue, green).
    const powellX = stationXY(m, "bart:powell")!.x;
    const montX = stationXY(m, "bart:montgomery-bart")!.x;
    const midX = (powellX + montX) / 2;
    const marketY = stationXY(m, "bart:powell")!.y;

    const sAtX = (lineId: string) => {
      const l = m.lines.find((x) => x.id === lineId)!;
      const segs = buildOffsetSegments(m, l, def, true);
      const seg = segs.find((sg) => Math.abs(sg.start[1] - marketY) < 1 && Math.abs(sg.end[1] - marketY) < 1 && sg.start[0] <= midX && sg.end[0] >= midX)!;
      const frac = (midX - seg.start[0]) / (seg.end[0] - seg.start[0]);
      return seg.s0 + frac * (seg.s1 - seg.s0);
    };

    const sRed = sAtX("bart:red");
    const sYellow = sAtX("bart:yellow");
    const sBlue = sAtX("bart:blue");
    const sGreen = sAtX("bart:green");

    const pRed = pointAt(m, "bart:red", sRed, { drawn: def, size: "lines" })!;
    const pYellow = pointAt(m, "bart:yellow", sYellow, { drawn: def, size: "lines" })!;
    const pBlue = pointAt(m, "bart:blue", sBlue, { drawn: def, size: "lines" })!;
    const pGreen = pointAt(m, "bart:green", sGreen, { drawn: def, size: "lines" })!;

    expect(pYellow.y - pRed.y).toBeCloseTo(LANE_GAP, 2);
    expect(pBlue.y - pYellow.y).toBeCloseTo(LANE_GAP, 2);
    expect(pGreen.y - pBlue.y).toBeCloseTo(LANE_GAP, 2);

    // Switch BART Red off: the remaining 3 lines close up around the centerline, so Yellow moves up by LANE_GAP / 2
    // and sits directly above Blue (which sits on the centerline!).
    const withoutRed = new Set(def);
    withoutRed.delete("bart:red");
    const pYellow3 = pointAt(m, "bart:yellow", sYellow, { drawn: withoutRed, size: "lines" })!;
    const pBlue3 = pointAt(m, "bart:blue", sBlue, { drawn: withoutRed, size: "lines" })!;
    expect(pYellow3.y).toBeCloseTo(marketY - LANE_GAP, 2);
    expect(pBlue3.y).toBeCloseTo(marketY, 2);

    // Switch all other BART lines off: Yellow alone collapses directly onto the centerline.
    const yellowOnly = new Set(["caltrain", "bart:yellow"]);
    const pYellow1 = pointAt(m, "bart:yellow", sYellow, { drawn: yellowOnly, size: "lines" })!;
    expect(pYellow1.y).toBeCloseTo(marketY, 2);
  });

  it("collapses bundled lines onto their trunk at network size, except when drawn solo", () => {
    const m = diagramModel();
    const def = defaultDrawn(m);
    const marketY = stationXY(m, "bart:powell")!.y;
    const midX = (stationXY(m, "bart:powell")!.x + stationXY(m, "bart:montgomery-bart")!.x) / 2;

    const sFor = (lineId: string) => {
      const l = m.lines.find((x) => x.id === lineId)!;
      const segs = buildOffsetSegments(m, l, def, true);
      const seg = segs.find((sg) => Math.abs(sg.start[1] - marketY) < 1 && Math.abs(sg.end[1] - marketY) < 1 && sg.start[0] <= midX && sg.end[0] >= midX)!;
      return seg.s0 + ((midX - seg.start[0]) / (seg.end[0] - seg.start[0])) * (seg.s1 - seg.s0);
    };

    // Multi-system network size: both Red and Green collapse to trunk centerline `marketY`.
    const netRed = pointAt(m, "bart:red", sFor("bart:red"), { drawn: def, size: "network" })!;
    const netGreen = pointAt(m, "bart:green", sFor("bart:green"), { drawn: def, size: "network" })!;
    expect(netRed.y).toBeCloseTo(marketY, 2);
    expect(netGreen.y).toBeCloseTo(marketY, 2);

    // BART solo at network size: lines stay drawn apart on their own lanes!
    const bartOnly = new Set(m.lines.filter((l) => l.system === "bart").map((l) => l.id));
    const soloRed = pointAt(m, "bart:red", sFor("bart:red"), { drawn: bartOnly, size: "network" })!;
    const soloGreen = pointAt(m, "bart:green", sFor("bart:green"), { drawn: bartOnly, size: "network" })!;
    expect(soloGreen.y - soloRed.y).toBeCloseTo(3 * LANE_GAP, 2);
  });
});
