// A train's place on the Lines diagram (WP31, item 1): between its two stops as far along as alongAt puts it, on the
// stop it stands at, at its next with no previous, against the line's order, and nowhere when the diagram lacks it.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { describe, expect, it } from "vitest";
import fixture from "../../../e2e/fixtures/network.json";
import { defaultDrawn, pointAt, SIZES, type DiagramModel } from "./model";
import { diagramModel } from "./server";
import { trainS, trainXY } from "./trainPlace";

const model: DiagramModel = diagramModel();
const line = (id: string) => model.lines.find((l) => l.id === id)!;
const stop = (lineId: string, i: number) => {
  const st = line(lineId).stops[i]!;
  return { id: model.stations[st.station]!.id, s: st.s };
};

const T0 = Date.parse("2026-11-26T19:40:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

/** A BART Yellow train between its line's 4th and 5th stops, reported halfway at T0, due at the 5th a minute later. */
function between(o: Partial<NetworkVehicle> = {}): NetworkVehicle {
  const a = stop("bart:yellow", 3), b = stop("bart:yellow", 4);
  return {
    id: "bart:test",
    system: "bart",
    line: "bart:yellow",
    alongM: 1500,
    asOf: iso(T0),
    source: "estimated",
    prev: { station: a.id, alongM: 1000, at: iso(T0 - 60_000) },
    next: { station: b.id, alongM: 2000, at: iso(T0 + 60_000) },
    provenance: "live",
    ...o,
  } as NetworkVehicle;
}

describe("trainS: a train's place along its line", () => {
  it("between two stops, as far along as its metres put it", () => {
    const a = stop("bart:yellow", 3), b = stop("bart:yellow", 4);
    const at = trainS(model, between(), T0)!;
    expect(at.line).toBe("bart:yellow");
    expect(at.s).toBeCloseTo((a.s + b.s) / 2, 6);
  });

  it("moves on by the page's clock toward its next stop, and never past it", () => {
    const a = stop("bart:yellow", 3), b = stop("bart:yellow", 4);
    // Half a minute on it has covered half of what was left: three quarters of the way.
    expect(trainS(model, between(), T0 + 30_000)!.s).toBeCloseTo(a.s + (b.s - a.s) * 0.75, 6);
    expect(trainS(model, between(), T0 + 10 * 60_000)!.s).toBeCloseTo(b.s, 6);
  });

  it("on the stop it stands at", () => {
    const b = stop("bart:yellow", 4);
    const v = between({ standing: b.id, alongM: 2000 });
    expect(trainS(model, v, T0)!.s).toBe(b.s);
  });

  it("at its next stop when it hasn't been seen to leave one", () => {
    const b = stop("bart:yellow", 4);
    const { prev: _prev, ...rest } = between();
    expect(trainS(model, rest as NetworkVehicle, T0)!.s).toBe(b.s);
  });

  it("running against the line's order: from the later stop back toward the earlier", () => {
    const a = stop("bart:yellow", 3), b = stop("bart:yellow", 4);
    const v = between({
      reverse: true,
      alongM: 1750,
      prev: { station: b.id, alongM: 2000, at: iso(T0 - 60_000) },
      next: { station: a.id, alongM: 1000, at: iso(T0 + 60_000) },
    });
    // A quarter of the way from the later stop.
    expect(trainS(model, v, T0)!.s).toBeCloseTo(b.s + (a.s - b.s) * 0.25, 6);
    expect(trainS(model, v, T0)!.s).toBeGreaterThan(a.s);
  });

  it("a loop's terminal: the call on the train's side of the loop", () => {
    const tria = line("ferry:tria");
    const calls = tria.stops.filter((x) => model.stations[x.station]!.id === "ferry:san-francisco-ferry-terminal");
    expect(calls).toHaveLength(2);
    const first = tria.stops[0]!, second = tria.stops[1]!, last = tria.stops[tria.stops.length - 1]!, beforeLast = tria.stops[tria.stops.length - 2]!;
    const id = (x: { station: number }) => model.stations[x.station]!.id;
    // Leaving the terminal on the way out: between its first call and the second stop.
    const out = { id: "ferry:x", system: "ferry", line: "ferry:tria", alongM: 50, asOf: iso(T0), source: "estimated", provenance: "live",
      prev: { station: id(first), alongM: 0, at: iso(T0 - 1000) }, next: { station: id(second), alongM: 100, at: iso(T0 + 60_000) } } as NetworkVehicle;
    const sOut = trainS(model, out, T0)!.s;
    expect(sOut).toBeGreaterThan(first.s);
    expect(sOut).toBeLessThan(second.s);
    // Coming back in: between the stop before last and the terminal's second call, not its first.
    const back = { ...out, prev: { station: id(beforeLast), alongM: 900, at: iso(T0 - 1000) }, next: { station: id(last), alongM: 1000, at: iso(T0 + 60_000) }, alongM: 950 } as NetworkVehicle;
    const sBack = trainS(model, back, T0)!.s;
    expect(sBack).toBeGreaterThan(beforeLast.s);
    expect(sBack).toBeLessThan(last.s);
  });

  it("nowhere when its line, or a stop it is between, isn't on the diagram, or the view gives it no stop", () => {
    expect(trainS(model, between({ line: "bart:nowhere" }), T0)).toBeNull();
    const v = between();
    expect(trainS(model, { ...v, prev: { ...v.prev!, station: "bart:not-a-station" } }, T0)).toBeNull();
    const { prev: _p, next: _n, ...bare } = v;
    expect(trainS(model, bare as NetworkVehicle, T0)).toBeNull();
  });

  describe("a Caltrain train only the timetable places (../network.ts › timetableVehicles: its metres and its way, no stop)", () => {
    /** As timetableVehicles makes it, with no live service. */
    const timetable = (o: Partial<NetworkVehicle> = {}): NetworkVehicle =>
      ({ id: "152", system: "caltrain", line: "caltrain", alongM: 5000, reverse: false, asOf: iso(T0), source: "timetable", provenance: "schedule", ...o }) as NetworkVehicle;

    it("sits where the island puts it on the map: between its two stations, as far from the first as its fraction", () => {
      const a = stop("caltrain", 4), b = stop("caltrain", 5);
      expect(trainS(model, timetable(), T0, { between: [a.id, b.id], fraction: 0.25 })).toEqual({ line: "caltrain", s: a.s + (b.s - a.s) * 0.25 });
    });

    it("northbound, from the later station back toward the earlier", () => {
      const a = stop("caltrain", 4), b = stop("caltrain", 5);
      const at = trainS(model, timetable({ reverse: true }), T0, { between: [b.id, a.id], fraction: 0.25 })!;
      expect(at.s).toBeCloseTo(b.s + (a.s - b.s) * 0.25, 6);
      expect(at.s).toBeGreaterThan(a.s);
    });

    it("at its station when the island has it there, and at the first station with no fraction", () => {
      const a = stop("caltrain", 4), b = stop("caltrain", 5);
      expect(trainS(model, timetable(), T0, { between: [a.id, a.id], fraction: 0 })!.s).toBe(a.s);
      expect(trainS(model, timetable(), T0, { between: [a.id, b.id] })!.s).toBe(a.s);
    });

    it("the view's own stops win over the island's place, and nothing is placed at a station the diagram lacks", () => {
      const a = stop("caltrain", 4), b = stop("caltrain", 5), c = stop("caltrain", 9);
      const live = timetable({ source: "reported", standing: c.id });
      expect(trainS(model, live, T0, { between: [a.id, b.id], fraction: 0.5 })!.s).toBe(c.s);
      expect(trainS(model, timetable(), T0, { between: [a.id, "not-a-station"], fraction: 0.5 })).toBeNull();
      expect(trainS(model, timetable(), T0)).toBeNull();
    });
  });

  it("standing at a stop the diagram leaves out, it is still placed between the stops it gives", () => {
    const a = stop("bart:yellow", 3), b = stop("bart:yellow", 4);
    const at = trainS(model, between({ standing: "bart:not-a-station" }), T0)!;
    expect(at.s).toBeGreaterThan(a.s);
    expect(at.s).toBeLessThan(b.s);
  });
});

describe("trainXY: a train as a point of the drawing", () => {
  const drawn = defaultDrawn(model);

  it.each(SIZES)("is the line's own point at %s", (size) => {
    const at = trainS(model, between(), T0)!;
    const p = pointAt(model, at.line, at.s, { drawn, size })!;
    expect(trainXY(model, between(), { drawn, size, now: T0 })).toEqual({ x: p.x, y: p.y });
  });

  it("lies between its two stops' marks on a straight run", () => {
    const a = model.stations.find((s) => s.id === stop("bart:yellow", 3).id)!;
    const b = model.stations.find((s) => s.id === stop("bart:yellow", 4).id)!;
    const p = trainXY(model, between(), { drawn, size: "lines", now: T0 })!;
    const lo = (k: "x" | "y") => Math.min(a[k], b[k]) - 12, hi = (k: "x" | "y") => Math.max(a[k], b[k]) + 12;
    expect(p.x).toBeGreaterThanOrEqual(lo("x"));
    expect(p.x).toBeLessThanOrEqual(hi("x"));
    expect(p.y).toBeGreaterThanOrEqual(lo("y"));
    expect(p.y).toBeLessThanOrEqual(hi("y"));
  });

  it("is null when its line isn't drawn", () => {
    const noYellow = new Set([...drawn].filter((id) => id !== "bart:yellow"));
    expect(trainXY(model, between(), { drawn: noYellow, size: "lines", now: T0 })).toBeNull();
  });

  it("places nearly every train of the e2e fixture, and only those the view gives a stop the diagram has", () => {
    const vs = (fixture as { vehicles: NetworkVehicle[] }).vehicles;
    const all = new Set(model.lines.map((l) => l.id));
    const placed = vs.filter((v) => trainXY(model, v, { drawn: all, size: "lines", now: Date.parse(v.asOf) }));
    const ids = new Set(model.stations.map((s) => s.id));
    for (const v of vs) {
      const known = (id?: string) => Boolean(id && ids.has(id));
      const placeable = (known(v.standing)) || (known(v.prev?.station) && known(v.next?.station)) || (!v.prev && known(v.next?.station)) || (!v.next && known(v.prev?.station));
      expect(placed.includes(v), v.id).toBe(placeable);
    }
    expect(placed.length).toBeGreaterThan(vs.length - 6);
  });
});
