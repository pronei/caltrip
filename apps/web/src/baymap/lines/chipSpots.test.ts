// Where Caltrain's chips sit (board 23): beside the line, on the side its station's name is not when that side is
// free, never on its own station's name, and never one on another; none at Whole network, where a train is a dot.
import { describe, expect, it } from "vitest";
import { chipBox, chipSpots, CHIP_OFF, CHIP_OFF_PICKED, type Box, type ChipAsk } from "./chipSpots";
import { defaultDrawn, pointAt, type DiagramModel, type DiagramSize } from "./model";
import { nameBox, placeNames, showsAtSize } from "./names";
import { diagramModel } from "./server";

const model: DiagramModel = diagramModel();
const drawn = defaultDrawn(model);
const cal = model.lines.find((l) => l.id === "caltrain")!;
const names = placeNames(model, drawn);
const hits = (a: Box, b: { x: number; y: number; w: number; h: number } | Box) => {
  const r = "w" in b ? { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } : b;
  return a.x0 < r.x1 && a.x1 > r.x0 && a.y0 < r.y1 && a.y1 > r.y0;
};
const ask = (id: string, s: number, o: Partial<ChipAsk> = {}): ChipAsk => ({ id, line: "caltrain", s, direction: "sb", ...o });
const boxOf = (a: ChipAsk, spot: ReturnType<typeof chipSpots> extends Map<string, infer S> ? S : never, size: DiagramSize) =>
  chipBox(pointAt(model, "caltrain", a.s, { drawn, size })!, spot, a.id, size, a.picked);

describe("Caltrain's chips", () => {
  it("are none at Whole network", () => {
    expect(chipSpots(model, drawn, "network", [ask("101", cal.stops[3]!.s)]).size).toBe(0);
  });

  for (const size of ["lines", "stops"] as const) {
    it(`never cover the name of the station the train stands at, at ${size}`, () => {
      const covered: string[] = [];
      for (const st of cal.stops) {
        const station = model.stations[st.station]!;
        const own = new Set(station.join !== undefined ? model.joins[station.join]!.map((i) => model.stations[i]!.id) : [station.id]);
        for (const direction of ["nb", "sb"] as const) {
          const a = ask("101", st.s, { direction });
          const box = boxOf(a, chipSpots(model, drawn, size, [a]).get("101")!, size);
          for (const n of names) if (own.has(n.id) && showsAtSize(n.from, size) && hits(box, nameBox(n, size))) covered.push(`${station.id} ${direction}`);
        }
      }
      expect(covered).toEqual([]);
    });
  }

  it("take the side the station's name is not when nothing is there, and are never level with a name on its side", () => {
    const spotAt = (id: string, size: DiagramSize = "lines") => {
      const st = cal.stops.find((x) => model.stations[x.station]!.id === id)!;
      return chipSpots(model, drawn, size, [ask("101", st.s)]).get("101");
    };
    // Named to the west at Lines, with nothing to the east.
    for (const id of ["hillsdale", "palo-alto", "sunnyvale"]) expect(spotAt(id), id).toBe("e");
    // Named to the south-east, with nothing to the west.
    expect(spotAt("san-francisco")).toBe("w");
    // Where a name is written, a chip level with the place is on the other side, or it goes round to a corner.
    for (const size of ["lines", "stops"] as const) {
      for (const st of cal.stops) {
        const station = model.stations[st.station]!;
        const written = names.some((n) => n.id === station.id && showsAtSize(n.from, size));
        const level = station.side.includes("E") ? "e" : station.side.includes("W") ? "w" : null;
        if (written && level) expect(spotAt(station.id, size), `${station.id} at ${size}`).not.toBe(level);
      }
    }
  });

  it("two trains passing are not drawn one on the other", () => {
    for (const size of ["lines", "stops"] as const) {
      for (const st of cal.stops.slice(0, -1)) {
        const s = st.s + 0.4 * (cal.stops[cal.stops.indexOf(st) + 1]!.s - st.s);
        const asks = [ask("101", s, { direction: "sb" }), ask("102", s, { direction: "nb" })];
        const spots = chipSpots(model, drawn, size, asks);
        expect(hits(boxOf(asks[0]!, spots.get("101")!, size), boxOf(asks[1]!, spots.get("102")!, size)), `${size} at ${s}`).toBe(false);
      }
    }
  });

  // The fixture's minute (e2e/fixtures/network.json, and the timetable's 612): 623 and 621 northbound with no previous
  // stop, at San José Diridon and at Tamien (17 m and 34 m short of them); 612 southbound just short of Diridon. Each
  // row says "approaching". A chip ahead of its place would read as a train already past the station.
  const all = new Set(model.lines.map((l) => l.id));
  const at = (id: string) => cal.stops.find((x) => model.stations[x.station]!.id === id)!.s;
  const fixture = () => [
    ask("623", at("san-jose-diridon"), { direction: "nb" }),
    ask("621", at("tamien"), { direction: "nb" }),
    ask("612", at("san-jose-diridon") - 1, { direction: "sb" }),
  ];

  for (const [which, lines] of [["the usual systems", drawn], ["every system", all]] as const) {
    for (const size of ["lines", "stops"] as const) {
      it(`623 at San José Diridon and 621 at Tamien keep level with their train, or behind it, with ${which} at ${size}`, () => {
        for (const a of fixture()) {
          const spot = chipSpots(model, lines, size, [a]).get(a.id)!;
          const p = pointAt(model, "caltrain", a.s, { drawn: lines, size })!;
          const box = chipBox(p, spot, a.id, size);
          const cy = (box.y0 + box.y1) / 2;
          // The spine runs down the drawing: northbound is up, so behind a northbound train is below its place.
          if (a.direction === "nb") expect(cy, `${a.id} at ${size}: ${spot}`).toBeGreaterThanOrEqual(p.y - 1e-6);
          else expect(cy, `${a.id} at ${size}: ${spot}`).toBeLessThanOrEqual(p.y + 1e-6);
        }
      });
    }
  }

  it("623 and 621 sit level with their station where a side covers no word, though it crosses VTA's stroke", () => {
    for (const lines of [drawn, all]) {
      for (const a of fixture().slice(0, 2)) expect(["e", "w"], a.id).toContain(chipSpots(model, lines, "lines", [a]).get(a.id));
    }
  });

  it("never take the corner ahead of their train, anywhere on the line, either way, at either size", () => {
    const ahead: string[] = [];
    for (const lines of [drawn, all]) {
      for (const size of ["lines", "stops"] as const) {
        for (let i = 0; i < cal.stops.length; i++) {
          const s0 = cal.stops[i]!.s, s1 = cal.stops[i + 1]?.s ?? s0;
          for (const s of [s0, s0 + 0.25 * (s1 - s0), s0 + 0.75 * (s1 - s0)]) {
            for (const direction of ["nb", "sb"] as const) {
              const spot = chipSpots(model, lines, size, [ask("101", s, { direction })]).get("101")!;
              // Southbound runs down the drawing, so a corner below is ahead of it; northbound, a corner above.
              if (spot[0] === (direction === "sb" ? "s" : "n")) ahead.push(`${size} ${direction} at ${model.stations[cal.stops[i]!.station]!.id}+${s - s0}: ${spot}`);
            }
          }
        }
      }
    }
    expect(ahead).toEqual([]);
  });

  it("the picked train's chip is placed first, and further off its line for the badge", () => {
    const s = cal.stops[5]!.s;
    const p = pointAt(model, "caltrain", s, { drawn, size: "lines" })!;
    const plain = chipBox(p, "e", "101", "lines"), picked = chipBox(p, "e", "101", "lines", true);
    expect(plain.x0 - p.x).toBeCloseTo(CHIP_OFF);
    expect(picked.x0 - p.x).toBeCloseTo(CHIP_OFF_PICKED);
    // The same place: the one picked keeps the side it would have had alone; the other steps aside.
    const alone = chipSpots(model, drawn, "lines", [ask("102", s, { picked: true })]).get("102");
    const both = chipSpots(model, drawn, "lines", [ask("101", s), ask("102", s, { picked: true })]);
    expect(both.get("102")).toBe(alone);
    expect(both.get("101")).not.toBe(both.get("102"));
  });
});
