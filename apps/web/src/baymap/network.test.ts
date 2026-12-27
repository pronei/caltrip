import { SYSTEMS, type Network } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { createCorridor } from "../map/corridor";
import { mapStations } from "../map/server";
import type { TimetableFeed } from "../map/timetable";
import { byKeyName, caltrainFrom, lineFeatures, pageOffsetMs, stopFeatures, swatchColor, timetableVehicles } from "./network";
import { pageNetwork, pageNetworkFrom, previewLines, sharedTrack, sideOf, systemLines, type PageNetwork } from "./server";
import { drawnLineFeatures, drawnStopFeatures } from "./soloStops";
import { defaults, type SystemsOn } from "./systems";
import type { LngLat, MapVehicle } from "../map/model";

const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
const N: PageNetwork = {
  about: { feed: "RG", version: "test", built: "2026-11-25", weekday: "20261125", saturday: "20261128" },
  lines: [
    { id: "caltrain", system: "caltrain", name: "Caltrain", color: "#15171c", shape: [[-122.4, 37.8], [-122.2, 37.5]], side: 0, slot: 0, facing: 1, lengthM: 37_000, stops: [] },
    { id: "bart:yellow", system: "bart", name: "Yellow", color: "#ffe800", shape: [[-122.41, 37.8], [-122.21, 37.5]], side: 1, slot: 0.5, facing: 1, lengthM: 37_000, stops: [] },
    { id: "bart:red", system: "bart", name: "Red", color: "#ff0000", shape: [[-122.41, 37.8], [-122.21, 37.5]], side: 1, slot: -0.5, facing: 1, lengthM: 37_000, stops: [] },
    { id: "vta:blue-line", system: "vta", name: "Blue Line", color: "#007acc", shape: [[-121.9, 37.4], [-121.8, 37.3]], side: 0, slot: 0, facing: 1, lengthM: 14_000, stops: [3] },
  ],
  stations: [
    { id: "millbrae", system: "caltrain", name: "Millbrae", at: [-122.38, 37.6], rank: 0, on: [], change: [] },
    { id: "bart:millbrae", system: "bart", name: "Millbrae", at: [-122.386, 37.6], rank: 0, on: [], change: [] },
    { id: "bart:san-bruno", system: "bart", name: "San Bruno", at: [-122.416, 37.638], rank: 1, on: [], change: [] },
    { id: "vta:baypointe", system: "vta", name: "Baypointe", at: [-121.9, 37.4], rank: 0, on: [], change: [] },
  ],
  interchanges: { millbrae: ["bart"] },
  empty: ["rail"],
  spacing: {},
};
/** A line `m` metres east of every point of `line`. */
const east = (line: LngLat[], m: number): LngLat[] => line.map(([x, y]) => [x + m / (111_195 * Math.cos((y * Math.PI) / 180)), y]);

/**
 * Metres of line `a` drawn on top of line `b` with only their system on: stretches of `a` within 60 m of `b` where
 * the two solo offsets (each to the right of its own line's direction) land on the same side at the same distance.
 * Worked out here from the shapes, apart from server.ts, so it checks the offsets rather than repeating them.
 */
function onTop(a: { shape: LngLat[]; offset: number }, b: { shape: LngLat[]; offset: number }): number {
  const m = ([x, y]: LngLat): [number, number] => [x * 111_195 * Math.cos((37.7 * Math.PI) / 180), y * 111_195];
  const pa = a.shape.map(m), pb = b.shape.map(m);
  let metres = 0;
  for (let k = 1; k < pa.length; k++) {
    const [ax, ay] = pa[k - 1], dx = pa[k][0] - ax, dy = pa[k][1] - ay, mid: [number, number] = [ax + dx / 2, ay + dy / 2];
    let best = Infinity, dir: [number, number] = [0, 0];
    for (let j = 1; j < pb.length; j++) {
      const [bx, by] = pb[j - 1], ex = pb[j][0] - bx, ey = pb[j][1] - by, l2 = ex * ex + ey * ey || 1;
      const t = Math.max(0, Math.min(1, ((mid[0] - bx) * ex + (mid[1] - by) * ey) / l2));
      const d = Math.hypot(mid[0] - bx - t * ex, mid[1] - by - t * ey);
      if (d < best) (best = d), (dir = [ex, ey]);
    }
    const way = dx * dir[0] + dy * dir[1] >= 0 ? 1 : -1;
    if (best <= 60 && a.offset === b.offset * way) metres += Math.hypot(dx, dy);
  }
  return metres;
}

describe("lineFeatures", () => {
  it("leaves out systems that are off", () => {
    expect(new Set(lineFeatures(N, { ...defaults(), bart: false }, null).features.map((f) => f.properties.system))).toEqual(new Set(["caltrain", "vta"]));
  });
  it("drawn: leaves out a line switched off on its own, and keeps the others' places (WP32, soloStops.ts)", () => {
    const N = pageNetwork();
    const NONE = new Set<string>();
    const ids = (off: ReadonlySet<string> = NONE) => drawnLineFeatures(lineFeatures(N, defaults(), null), off).features.map((f) => f.properties.id);
    expect(ids()).toContain("bart:green");
    expect(ids(new Set(["bart:green"]))).toEqual(ids().filter((id) => id !== "bart:green"));
    // On alone, the lines left keep their own slots: nothing shifts sideways when a neighbour goes.
    const solo = { ...Object.fromEntries(SYSTEMS.map((id) => [id, false])), bart: true } as SystemsOn;
    const offsets = (off: ReadonlySet<string> = NONE) => new Map(drawnLineFeatures(lineFeatures(N, solo, "bart"), off).features.map((f) => [f.properties.id, f.properties.offset]));
    const all = offsets(), some = offsets(new Set(["bart:green", "bart:red"]));
    expect([...some.keys()].sort()).toEqual(["bart:blue", "bart:grey", "bart:orange", "bart:yellow"]);
    for (const [id, o] of some) expect(o, id).toBe(all.get(id));
  });
});

describe("stopFeatures with lines off", () => {
  it("leaves out a station only a switched-off line serves, and keeps one another line still serves", () => {
    const N = pageNetwork();
    const names = (off: ReadonlySet<string> = new Set()) => new Set(drawnStopFeatures(stopFeatures(N, defaults(), 16), N, off).features.filter((f) => f.properties.system === "bart").map((f) => f.properties.name));
    expect(names().has("OAK")).toBe(true);
    const noGrey = names(new Set(["bart:grey"]));
    expect(noGrey.has("OAK"), "Oak is on the Grey line alone").toBe(false);
    // Coliseum is on the Grey line and others: it stays.
    expect(noGrey.has("Oakland Coliseum BART")).toBe(true);
    expect(names(new Set(["bart:yellow"])).has("Antioch")).toBe(false);
  });
});

describe("lineFeatures, as before", () => {
  it("several systems on: no offsets, no line colours", () => {
    for (const f of lineFeatures(N, defaults(), null).features) expect([f.properties.offset, f.properties.solo, f.properties.color]).toEqual([0, false, ""]);
  });
  it("one system on: its lines sit side by side in their own colours, in the key's order", () => {
    const fs = lineFeatures(N, { ...allOff, bart: true }, "bart").features;
    expect(fs.map((f) => f.properties.offset)).toEqual([-0.5, 0.5]);
    expect(fs.map((f) => f.properties.color)).toEqual(["#ff0000", "#ffe800"]);
    expect(fs.every((f) => f.properties.solo)).toBe(true);
  });
  it("one system on: the order side by side is the lines' names in the key, not their ids", () => {
    // Three ferries a kilometre apart, so none shares track and every one faces 1: their places are their order alone.
    const line = (id: string, name: string, lat: number) => ({ id, name, color: "#cc3333", routeIds: [], shape: [[-122.4, lat], [-122.3, lat]] as LngLat[], lengthM: 9_000, stops: [] });
    const raw: Network = { about: N.about, systems: [{ id: "ferry", operators: ["SB"], lines: [line("ferry:a", "Vallejo", 37.8), line("ferry:b", "Alameda Seaplane", 37.81), line("ferry:c", "Larkspur", 37.82)], stations: [] }], interchanges: {} };
    const fs = lineFeatures(pageNetworkFrom(raw), { ...allOff, ferry: true }, "ferry").features;
    expect(fs.map((f) => [f.properties.name, f.properties.offset])).toEqual([["Alameda Seaplane", -1], ["Larkspur", 0], ["Vallejo", 1]]);
  });
  it("carries each line's side for the near band", () => {
    expect(lineFeatures(N, defaults(), null).features.find((f) => f.properties.id === "bart:red")!.properties.side).toBe(1);
  });
  it("one system on: a line whose agency publishes no colour keeps none, for the style to draw in its system's", () => {
    const net: PageNetwork = { ...N, lines: N.lines.map((l) => (l.id === "bart:red" ? { ...l, color: "" } : l)) };
    expect(lineFeatures(net, { ...allOff, bart: true }, "bart").features.map((f) => f.properties.color)).toEqual(["", "#ffe800"]);
  });
  it("one system on: two lines sharing track the opposite way round sit side by side, not one on top of the other", () => {
    // ACE's shape runs Stockton to San José and the Capitol Corridor's San José north: on the track they share, one's
    // right is the other's left, so the same pair of offsets would put both lines in one place.
    const north: LngLat[] = [[-121.9, 37.33], [-121.95, 37.4], [-122.0, 37.5]];
    const line = (id: string, shape: LngLat[]) => ({ id, name: id, color: "#77297d", routeIds: [], shape, lengthM: 20_000, stops: [] });
    const raw: Network = {
      about: N.about,
      systems: [{ id: "rail", operators: ["CE", "AM"], lines: [line("rail:ace", east(north, 15).reverse()), line("rail:cc", north)], stations: [] }],
      interchanges: {},
    };
    const net = pageNetworkFrom(raw);
    const fs = lineFeatures(net, { ...allOff, rail: true }, "rail").features;
    const drawn = (id: string) => ({ shape: net.lines.find((l) => l.id === id)!.shape, offset: fs.find((f) => f.properties.id === id)!.properties.offset });
    expect(onTop(drawn("rail:ace"), drawn("rail:cc"))).toBe(0);
    expect(onTop(drawn("rail:cc"), drawn("rail:ace"))).toBe(0);
  });
  it("a line that goes out along another's route and back along it too keeps off it: the set moves half a place", () => {
    // Centred, the two would sit at -0.5 and 0.5, each the other's mirror: the loop's way out lands on the other line
    // facing one way, its way back facing the other. Half a place over, at -1 and 0, neither lands on the other.
    const out: LngLat[] = [[-122.39, 37.79], [-122.43, 37.84], [-122.44, 37.87]];
    const line = (id: string, name: string, shape: LngLat[]) => ({ id, name, color: "#cc3333", routeIds: [], shape, lengthM: 10_000, stops: [] });
    const raw: Network = {
      about: N.about,
      systems: [{ id: "ferry", operators: ["SB"], lines: [line("ferry:aisf", "Angel Island", out), line("ferry:tria", "Triangle", [...east(out, 10), ...east(out, 10).reverse().slice(1)])], stations: [] }],
      interchanges: {},
    };
    const net = pageNetworkFrom(raw);
    expect(net.lines.map((l) => [l.id, l.slot])).toEqual([["ferry:aisf", -1], ["ferry:tria", 0]]);
    const fs = lineFeatures(net, { ...allOff, ferry: true }, "ferry").features;
    const drawn = (id: string) => ({ shape: net.lines.find((l) => l.id === id)!.shape, offset: fs.find((f) => f.properties.id === id)!.properties.offset });
    expect(onTop(drawn("ferry:tria"), drawn("ferry:aisf"))).toBe(0);
    expect(onTop(drawn("ferry:aisf"), drawn("ferry:tria"))).toBe(0);
  });
  it("a little shared track, under what one offset per line can't help, leaves a system centred", () => {
    // The second line runs 300 m out along the first and back, then away: centred, its way out or back lands on the
    // first for those 300 m whichever way it faces, which is under the 1000 m that shapes turning into a terminus make.
    const north: LngLat[] = [[-122.2, 37.4], [-122.2, 37.5]];
    const spur: LngLat[] = [[-122.2001, 37.4], [-122.2001, 37.4027], [-122.2002, 37.4], [-122.25, 37.4]];
    const line = (id: string, name: string, shape: LngLat[]) => ({ id, name, color: "#007acc", routeIds: [], shape, lengthM: 11_000, stops: [] });
    const raw: Network = { about: N.about, systems: [{ id: "vta", operators: ["SC"], lines: [line("vta:a", "Blue Line", north), line("vta:b", "Green Line", spur)], stations: [] }], interchanges: {} };
    // It does share track with the first, both ways round, for a few hundred metres.
    const shared = sharedTrack(spur, north);
    for (const m of [shared.same, shared.opposite]) expect(m).toBeGreaterThan(200);
    for (const m of [shared.same, shared.opposite]) expect(m).toBeLessThan(500);
    expect(pageNetworkFrom(raw).lines.map((l) => l.slot)).toEqual([-0.5, 0.5]);
  });
  it("a line from a network file older than its slot (a device's cached copy) sits on its centreline, never NaN", () => {
    const old = { ...N, lines: N.lines.map(({ slot: _, ...l }) => ({ ...l, facing: l.id === "bart:red" ? -1 : 1 })) } as unknown as PageNetwork;
    const offsets = lineFeatures(old, { ...allOff, bart: true }, "bart").features.map((f) => f.properties.offset);
    expect(offsets).toHaveLength(2);
    for (const o of offsets) expect(o === 0, String(o)).toBe(true);
  });
  it("lines that only cross keep their places: a crossing isn't shared track", () => {
    // The T's Central Subway passes under the J's Market Street at an angle: near the crossing the two are close
    // but not side by side, and neither should move to the other hand for it.
    const line = (id: string, shape: LngLat[]) => ({ id, name: id, color: "#bf2b45", routeIds: [], shape, lengthM: 2_000, stops: [] });
    const raw: Network = {
      about: N.about,
      systems: [{ id: "muni", operators: ["SF"], lines: [line("muni:j", [[-122.42, 37.78], [-122.4, 37.78]]), line("muni:t", [[-122.4, 37.79], [-122.42, 37.77]])], stations: [] }],
      interchanges: {},
    };
    expect(pageNetworkFrom(raw).lines.map((l) => [l.id, l.facing])).toEqual([["muni:j", 1], ["muni:t", 1]]);
  });
});

describe("a line's swatch in the sheet", () => {
  it("is the agency's colour, or its system's token where the agency publishes none", () => {
    expect(swatchColor("bart", "#ff0000")).toBe("#ff0000");
    expect(swatchColor("rail", "")).toBe("var(--ct-system-rail)");
  });
});

describe("the page network's ranks", () => {
  it("carries every station's rank from the network file, Caltrain's too", () => {
    const n = pageNetwork();
    expect(n.stations.every((s) => [0, 1, 2].includes(s.rank))).toBe(true);
    expect(n.stations.find((s) => s.id === "millbrae")?.rank).toBe(0);
    expect(n.stations.find((s) => s.id === "bart:mlbr" || (s.system === "bart" && s.name.startsWith("Millbrae")))?.rank).toBe(0);
  });
});

describe("stopFeatures", () => {
  it("Caltrain's stops are not in stopFeatures: they are drawn as station marks", () => {
    const fs = stopFeatures(N, defaults(), 15).features;
    expect(fs.some((f) => f.properties.system === "caltrain")).toBe(false);
    expect(fs.map((f) => f.properties.id)).toEqual(["bart:millbrae", "bart:san-bruno", "vta:baypointe"]);
  });
  it("leaves out systems that are off", () => {
    expect(stopFeatures(N, { ...defaults(), vta: false }, 15).features.map((f) => f.properties.id)).toEqual(["bart:millbrae", "bart:san-bruno"]);
  });
  it("draws by rank as the zoom grows, and names one step later", () => {
    const ids = (z: number, on: SystemsOn = defaults()) => stopFeatures(N, on, z).features.map((f) => `${f.properties.id}${f.properties.named ? "*" : ""}`);
    expect(ids(9)).toEqual([]);
    expect(ids(10)).toEqual(["bart:millbrae", "vta:baypointe"]);
    expect(ids(11)).toEqual(["bart:millbrae*", "bart:san-bruno", "vta:baypointe*"]);
    expect(ids(12)).toEqual(["bart:millbrae*", "bart:san-bruno*", "vta:baypointe*"]);
  });
  it("with one system on and no spacing in the network file, its ranks 0 and 1 show from the start, as Caltrain's do", () => {
    const bartOnly = { ...allOff, bart: true };
    expect(stopFeatures(N, bartOnly, 8).features.map((f) => [f.properties.id, f.properties.named])).toEqual([["bart:millbrae", true], ["bart:san-bruno", false]]);
  });
});

describe("sideOf", () => {
  const north: LngLat[] = [[-122.2, 37.40], [-122.2, 37.45], [-122.2, 37.50]];
  it("a line 60 m east of a northbound line is on its right; west is left; one 5 km away is 0", () => {
    expect(sideOf(east(north, 60), north)).toBe(1);
    expect(sideOf(east(north, -60), north)).toBe(-1);
    expect(sideOf(east(north, 5000), north)).toBe(0);
  });
  it("follows the reference line's direction", () => {
    expect(sideOf(east(north, 60), [...north].reverse())).toBe(-1);
  });
});

describe("the page network", () => {
  const net = pageNetwork();
  it("carries no feed ids; each line's stops are indexes into the stations, never the feed's ids", () => {
    expect(JSON.stringify(net)).not.toMatch(/routeIds|stopIds|alongM/);
    for (const l of net.lines) expect(l.stops.every((i) => Number.isInteger(i) && i >= 0 && i < net.stations.length), l.id).toBe(true);
  });
  it("has Caltrain, BART, VTA and Muni with lines, and stations at their places", () => {
    for (const s of ["caltrain", "bart", "vta", "muni"]) expect(net.lines.some((l) => l.system === s)).toBe(true);
    expect(net.stations.find((s) => s.id === "millbrae")?.system).toBe("caltrain");
    expect(net.interchanges.millbrae).toEqual(["bart"]);
  });
  it("Capitol Corridor publishes no route colour: its line has none, so it is drawn in Regional rail's", () => {
    expect(net.lines.find((l) => l.id === "rail:cc")!.color).toBe("");
    for (const l of net.lines) expect(l.color, l.id).toMatch(/^(#[0-9a-f]{6})?$/);
  });
  it("with any one system on, no line is drawn on top of another where they share track", () => {
    for (const system of SYSTEMS.filter((id) => id !== "caltrain")) {
      const fs = lineFeatures(net, { ...allOff, [system]: true }, system).features;
      const drawn = fs.map((f) => ({ id: f.properties.id, offset: f.properties.offset, shape: net.lines.find((l) => l.id === f.properties.id)!.shape }));
      // A few hundred metres where shapes turn into a terminus can't be helped by one offset per line.
      for (const a of drawn) for (const b of drawn) if (a !== b) expect(onTop(a, b), `${a.id} on ${b.id}`).toBeLessThan(1000);
    }
  });
  it("this week's lines sit one place apart in each system, centred or half a place over (the rule is tested on fixtures above)", () => {
    for (const system of SYSTEMS.filter((id) => id !== "caltrain")) {
      const slots = net.lines.filter((l) => l.system === system).sort(byKeyName).map((l) => l.slot);
      if (!slots.length) continue;
      slots.forEach((slot, i) => i && expect(slot - slots[i - 1], system).toBe(1));
      expect([0, 0.5], system).toContain(Math.abs(slots.reduce((a, b) => a + b, 0) / slots.length));
    }
  });
  it("a solo system's lines sit side by side in the key's order", () => {
    for (const system of SYSTEMS.filter((id) => id !== "caltrain")) {
      const fc = lineFeatures(net, { ...allOff, [system]: true }, system);
      const mine = fc.features.filter((f) => f.properties.system === system);
      const names = mine.map((f) => f.properties.name);
      expect(names, system).toEqual([...names].sort((a, b) => byKeyName({ name: a }, { name: b })));
      // Each line's place, before its facing turns it to the other hand, runs from one side to the other in that order.
      const slots = mine.map((f) => f.properties.offset * net.lines.find((l) => l.id === f.properties.id)!.facing);
      expect(slots, system).toEqual([...slots].sort((a, b) => a - b));
      // ...and the key lists them so.
      expect(systemLines()[system]!.map((l) => l.name), system).toEqual(names);
    }
  });
  it("each system's key lists its lines in byKeyName's order, numbers as numbers, a line without a colour in its system's", () => {
    const line = (id: string, system: PageNetwork["lines"][number]["system"], name: string, color = "#123456") => ({ id, system, name, color, shape: [] as LngLat[], side: 0 as const, slot: 0, facing: 1 as const, lengthM: 1, stops: [] });
    const fixture: PageNetwork = { ...N, lines: [line("c", "caltrain", "Caltrain"), line("m:10", "muni", "Line 10"), line("m:9", "muni", "Line 9"), line("r:b", "rail", "Capitol Corridor", ""), line("r:a", "rail", "Altamont Commuter Express")] };
    const key = systemLines(fixture);
    expect(key.muni!.map((l) => l.name)).toEqual(["Line 9", "Line 10"]);
    expect(key.rail).toEqual([{ id: "r:a", name: "Altamont Commuter Express", color: "#123456" }, { id: "r:b", name: "Capitol Corridor", color: "var(--ct-system-rail)" }]);
    expect(key.caltrain).toBeUndefined();
  });
  it("this week's keys are in that order too, and Caltrain has none", () => {
    const key = systemLines();
    for (const [system, lines] of Object.entries(key)) {
      const names = lines!.map((l) => l.name);
      expect(names, system).toEqual([...names].sort((a, b) => byKeyName({ name: a }, { name: b })));
    }
    expect(key.caltrain).toBeUndefined();
  });
  it("puts BART beside Caltrain at Millbrae on one side, and VTA's far lines on neither", () => {
    expect(Math.abs(net.lines.find((l) => l.id === "bart:red")!.side)).toBe(1);
    expect(net.lines.find((l) => l.id === "caltrain")!.side).toBe(0);
  });
  it("a system with no lines is listed as empty", () => {
    const raw: Network = { about: net.about, systems: [{ id: "caltrain", operators: ["CT"], lines: [], stations: [] }, { id: "rail", operators: [], lines: [], stations: [] }], interchanges: {} };
    expect(pageNetworkFrom(raw).empty).toEqual(["caltrain", "bart", "vta", "muni", "ferry", "rail"]);
    expect(net.empty).toEqual([]);
  });
  it("the preview thins every on-at-first line other than Caltrain's to 60 points", () => {
    const p = previewLines();
    expect(p.length).toBeGreaterThan(10);
    expect(new Set(p.map((l) => l.system))).toEqual(new Set(["bart", "vta", "muni"]));
    for (const l of p) expect(l.d.length).toBeLessThanOrEqual(60);
  });
});

describe("Caltrain's trains from the network view", () => {
  const corridor = createCorridor(mapStations());
  const iso = (t: number) => new Date(t).toISOString();
  const AT = Date.parse("2026-11-26T18:00:00-08:00");
  const feed = { schedule: { train: (n: number) => (n === 522 ? { service: "express", direction: "sb", stops: [{ stationId: "san-francisco" }, { stationId: "san-jose-diridon" }] } : undefined) } } as unknown as Pick<TimetableFeed, "schedule">;
  const v = (o: Partial<NetworkVehicle>): NetworkVehicle => ({
    id: "522", system: "caltrain", line: "caltrain", alongM: 47_000, asOf: iso(AT), source: "reported", provenance: "live",
    prev: { station: "menlo-park", alongM: 46_243, at: iso(AT - 60_000) }, next: { station: "palo-alto", alongM: 48_299, at: iso(AT + 60_000) }, ...o,
  });
  it("a train between two stops is between them, as far along as its alongM says", () => {
    const [t] = caltrainFrom([v({})], feed, corridor);
    expect(t.train).toBe(522);
    expect(t.between).toEqual(["menlo-park", "palo-alto"]);
    expect(t.fraction).toBeCloseTo((47_000 - 46_243) / (48_299 - 46_243), 3);
    expect(t.service).toBe("express");
    expect(t.direction).toBe("sb");
    expect(t.provenance).toBe("live");
    expect(t.estimated).toBeUndefined();
    expect(Number.isFinite(t.lat) && Number.isFinite(t.lon)).toBe(true);
  });
  it("a standing train is at its station", () => {
    const [t] = caltrainFrom([v({ standing: "palo-alto", alongM: 48_299 })], feed, corridor);
    expect(t.between).toEqual(["palo-alto", "palo-alto"]);
    expect(t.fraction).toBe(0);
    expect(t.boarding).toBe(true);
  });
  it("a train number missing from the timetable slice is kept, as a Local, its direction from its travel", () => {
    const list = caltrainFrom([v({ id: "999", reverse: true, prev: { station: "palo-alto", alongM: 48_299, at: iso(AT) }, next: { station: "menlo-park", alongM: 46_243, at: iso(AT + 60_000) } })], feed, corridor);
    expect(list).toHaveLength(1);
    expect(list[0].service).toBe("local");
    expect(list[0].direction).toBe("nb");
    expect(list[0].between).toEqual(["palo-alto", "menlo-park"]);
  });
  it("a trip first seen mid-run (no prev) is between the stop before its next one and that stop", () => {
    const [t] = caltrainFrom([v({ prev: undefined })], feed, corridor);
    expect(t.between).toEqual(["menlo-park", "palo-alto"]);
  });
  // 2026-12-26: southbound 654, waiting 75 m past San Francisco, was "between 22nd Street and San Francisco".
  it("a train waiting a little past its first stop is at it, and one past its last stop isn't from beyond it", () => {
    const [origin] = caltrainFrom([v({ alongM: 75, prev: undefined, next: { station: "san-francisco", alongM: 0, at: iso(AT) } })], feed, corridor);
    expect(origin).toMatchObject({ direction: "sb", between: ["san-francisco", "san-francisco"], fraction: 0 });
    const end = corridor.station("san-jose-diridon")!.measure;
    const [terminus] = caltrainFrom([v({ alongM: end + 60, prev: undefined, next: { station: "san-jose-diridon", alongM: end, at: iso(AT) } })], feed, corridor);
    expect(terminus).toMatchObject({ direction: "sb", between: ["san-jose-diridon", "san-jose-diridon"], fraction: 0 });
    // The same by the train's own travel where the timetable doesn't have it.
    expect(caltrainFrom([v({ id: "999", alongM: 75, prev: undefined, next: { station: "san-francisco", alongM: 0, at: iso(AT) } })], feed, corridor)[0]).toMatchObject({ direction: "sb", between: ["san-francisco", "san-francisco"] });
  });
  it("estimated and timetable places say so; other systems are left out", () => {
    const list = caltrainFrom([v({ source: "estimated" }), v({ id: "bart:1", system: "bart", line: "bart:red" })], feed, corridor);
    expect(list).toHaveLength(1);
    expect(list[0].estimated).toBe("stop-times");
    expect(caltrainFrom([v({ source: "timetable" })], feed, corridor)[0].provenance).toBe("schedule");
  });
});

describe("Caltrain's timetable-only trains on the network line", () => {
  const corridor = createCorridor(mapStations());
  const AT = Date.parse("2026-11-26T18:00:00-08:00");
  const t: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["menlo-park", "palo-alto"], fraction: 0.5, asOf: "", provenance: "schedule", service: "local", direction: "nb", boarding: false };
  it("each becomes a hollow mark where the timetable puts it, its direction its travel", () => {
    const [v] = timetableVehicles([t], corridor, AT);
    const mp = corridor.station("menlo-park")!.measure, pa = corridor.station("palo-alto")!.measure;
    expect(v).toMatchObject({ id: "150", system: "caltrain", line: "caltrain", source: "timetable", provenance: "schedule", reverse: true, asOf: new Date(AT).toISOString() });
    expect(v.alongM).toBeCloseTo((mp + pa) / 2, 0);
  });
});

describe("the page's clock", () => {
  const L = (o: { status?: string; clockOffsetMs?: number | null; offsetMs?: number }) => ({ status: "live", clockOffsetMs: null, offsetMs: 0, ...o }) as never;
  it("follows the network stream's heartbeat, 511's too", () => {
    expect(pageOffsetMs(L({ clockOffsetMs: -300_000 }), null)).toBe(-300_000);
    expect(pageOffsetMs(L({ clockOffsetMs: -300_400 }), null)).toBe(-300_000); // to the second: heartbeat noise doesn't move marks
  });
  it("with no network topic, follows the vehicles stream (a replay's evening, or 511's clock)", () => {
    expect(pageOffsetMs(L({ status: "not-found" }), L({ clockOffsetMs: 7_000 }))).toBe(7_000);
    expect(pageOffsetMs(L({ status: "not-found" }), L({ offsetMs: -3_600_000 }))).toBe(-3_600_000);
  });
  it("is the device's with no service", () => {
    expect(pageOffsetMs(null, null)).toBe(0);
  });
});
