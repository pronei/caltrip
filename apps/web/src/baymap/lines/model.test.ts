import rawNetwork from "@caltrip/data/generated/network.json";
import { changesOf as diagramChangesOf, layout } from "@caltrip/data/diagram";
import { SYSTEM_DEFAULT_ON, SYSTEMS, type Network, type SystemId } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { changesOf as baymapChangesOf, pageNetwork } from "../server";
import { buildMarks } from "./marks";
import {
  buildDiagram,
  buildLineRuns,
  buildOffsetSegments,
  CELL,
  DEFAULT_ON,
  defaultDrawn,
  LANE_GAP,
  pointAt,
  SCALE,
  SIZES,
  soloSystem,
  stationXY,
} from "./model";
import { placeNames } from "./names";
import { diagramModel } from "./server";
import { drawnSets } from "./testSets";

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

  it("restates SYSTEM_DEFAULT_ON exactly (DEFAULT_ON keeps the network module out of the lazy chunk)", () => {
    expect(DEFAULT_ON).toEqual(SYSTEM_DEFAULT_ON);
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

describe("bundles keep their lines in order", () => {
  const m = diagramModel();
  const sets = drawnSets(m);

  // Where lines pass from one bundle straight into the next, each keeps its side of every other line doing the same.
  it.each(sets)("%s: lines passing from one bundle into the next keep their order across it", (_label, drawn) => {
    // At each joint of two bundles: each line through it, with its offsets on the way in and out, in the frame of
    // travel from the lower-numbered bundle to the higher.
    const joints = new Map<string, { line: string; inOff: number; outOff: number }[]>();
    for (const line of m.lines) {
      if (!drawn.has(line.id)) continue;
      const segs = buildOffsetSegments(m, line, drawn, false);
      for (let k = 1; k < segs.length; k++) {
        const a = segs[k - 1]!;
        const b = segs[k]!;
        if (a.bundleIndex < 0 || b.bundleIndex < 0 || a.bundleIndex === b.bundleIndex) continue;
        const forward = a.bundleIndex < b.bundleIndex;
        const [first, second] = forward ? [a, b] : [b, a];
        const sign = forward ? 1 : -1;
        const key = `${first.bundleIndex}>${second.bundleIndex} at ${line.points[k]!.join(",")}`;
        const list = joints.get(key) ?? [];
        list.push({ line: line.id, inOff: sign * first.offset, outOff: sign * second.offset });
        joints.set(key, list);
      }
    }
    const swapped: string[] = [];
    for (const [key, list] of joints) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const p = list[i]!;
          const q = list[j]!;
          if (Math.sign(p.inOff - q.inOff) !== Math.sign(p.outOff - q.outOff)) swapped.push(`${p.line} / ${q.line}, bundles ${key}`);
        }
      }
    }
    expect(swapped).toEqual([]);
  });

  // Ferry Vallejo leaves San Francisco inside the loop the Triangle route draws (north to Tiburon, back by Angel
  // Island) and ends outside it, so those two must cross. Nothing else may.
  const MUST_CROSS = new Set(["ferry:tria ferry:vjo"]);
  it.each(sets)("%s: lines of one system that share a bundle never cross outside a station mark", (_label, drawn) => {
    const marks = buildMarks(m, drawn, placeNames(m, drawn));
    const half = (mk: (typeof marks)[number]) => (mk.caltrainId ? 6.25 : mk.big ? 5.5 : 4.5);
    const toBar = (p: [number, number], a: [number, number], b: [number, number]) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    const underMark = (p: [number, number]) => marks.some((mk) => toBar(p, mk.lane.a, mk.lane.b) <= half(mk));
    // A crossing, or one line's stroke stopping on another's (a jog that steps over it counts).
    const cross = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]): [number, number] | null => {
      const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (Math.abs(den) < 1e-9) return null;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
      const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
      const inT = t > -1e-3 && t < 1 + 1e-3;
      const inU = u > -1e-3 && u < 1 + 1e-3;
      const endT = t < 1e-3 || t > 1 - 1e-3;
      const endU = u < 1e-3 || u > 1 - 1e-3;
      return inT && inU && !(endT && endU) ? [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] : null;
    };
    const lines = m.lines.filter((l) => drawn.has(l.id));
    const polys = new Map(lines.map((l) => [l.id, buildLineRuns(m, l, drawn).flatMap((r) => r.points)]));
    const share = (a: string, b: string) => m.bundles.some((bd) => bd.lines.includes(a) && bd.lines.includes(b));
    const found: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const p = lines[i]!;
        const q = lines[j]!;
        if (p.system !== q.system || !share(p.id, q.id) || MUST_CROSS.has([p.id, q.id].sort().join(" "))) continue;
        const A = polys.get(p.id)!;
        const B = polys.get(q.id)!;
        for (let a = 1; a < A.length; a++) {
          for (let b = 1; b < B.length; b++) {
            const x = cross(A[a - 1]!, A[a]!, B[b - 1]!, B[b]!);
            if (x && !underMark(x)) found.push(`${p.id} x ${q.id} at cell ${x.map((v) => Math.round(v / CELL)).join(",")}`);
          }
        }
      }
    }
    expect(found).toEqual([]);
  });
});

describe("stop marks", () => {
  const m = diagramModel();
  const AXES = [0, 45, 90, 135];
  const axisOf = (a: [number, number], b: [number, number]) => {
    const deg = (((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) % 180 + 180) % 180;
    return AXES.find((x) => Math.abs(deg - x) < 0.5 || Math.abs(deg - x - 180) < 0.5) ?? deg;
  };

  type P = [number, number];
  const toSeg = (p: P, a: P, b: P) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const side = (p: P, a: P, b: P) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  const segToSeg = (a: P, b: P, c: P, d: P) =>
    side(c, a, b) * side(d, a, b) < 0 && side(a, c, d) * side(b, c, d) < 0
      ? 0
      : Math.min(toSeg(a, c, d), toSeg(b, c, d), toSeg(c, a, b), toSeg(d, a, b));

  // A stop's mark is a dot or a bar on one of the four octilinear axes, and every line stopping there runs under its
  // ink at Lines (the outline's half width: 4.5 a plain stop, 5.5 a large one, 6.25 a Caltrain stop).
  it.each(drawnSets(m))("%s: every mark is a dot or an octilinear bar that every stopping line runs under", (_label, drawn) => {
    const marks = buildMarks(m, drawn, placeNames(m, drawn));
    const bad: string[] = [];
    for (const mk of marks) {
      const { a, b } = mk.lane;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-3 && !AXES.includes(axisOf(a, b))) bad.push(`${mk.primaryId} tilted ${axisOf(a, b).toFixed(1)}°`);
      const ink = mk.caltrainId ? 6.25 : mk.big ? 5.5 : 4.5;
      for (const idx of mk.members) {
        const st = m.stations[idx]!;
        for (const line of m.lines) {
          if (!drawn.has(line.id) || !line.stops.some((sp) => sp.station === idx)) continue;
          const d = Math.min(...buildOffsetSegments(m, line, drawn, false).map((sg) => segToSeg(sg.start, sg.end, a, b)));
          if (d > ink) bad.push(`${mk.primaryId}: ${line.id} at ${st.id} passes ${d.toFixed(1)} from the mark`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("draws the stops the review found tilted (Millbrae, Van Ness, Convention Center, West Portal, Santa Clara) as straight bars", () => {
    const all = new Set(m.lines.map((l) => l.id));
    const marks = buildMarks(m, all, placeNames(m, all));
    for (const id of ["millbrae", "muni:15419", "vta:ps-conv", "muni:16739", "santa-clara"]) {
      const mk = marks.find((x) => x.members.some((idx) => m.stations[idx]!.id === id));
      expect(mk, id).toBeDefined();
      const { a, b } = mk!.lane;
      expect(Math.hypot(b[0] - a[0], b[1] - a[1]), `${id} is a bar`).toBeGreaterThan(1);
      expect(AXES, `${id} bar angle`).toContain(axisOf(a, b));
    }
  });
});
