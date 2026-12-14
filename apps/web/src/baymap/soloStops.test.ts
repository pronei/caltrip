// One system on alone: what the network file gives each station (its lines, the systems to change to, each system's
// stop spacing), and the dots a station is drawn as on its own lines.
import { SYSTEMS } from "@caltrip/data/network";
import raw from "@caltrip/data/generated/network.json";
import type { Network } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { distance } from "../map/geo";
import type { LngLat } from "../map/model";
import { measure, pointAt } from "./along";
import { lineFeatures, soloShows, stopFeatures } from "./network";
import { changesOf, nearestOn, pageNetwork, spacingOf } from "./server";
import { dotAt, namePlace, NAME_PAD_EM, soloDotFeatures, soloStops, withoutLines } from "./soloStops";
import { measureLines } from "./trainLayers";
import type { SystemsOn } from "./systems";

const N = pageNetwork();
const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
const only = (id: keyof SystemsOn): SystemsOn => ({ ...allOff, [id]: true });
const MEASURED = measureLines(N.lines);
const placesOf = (system: keyof SystemsOn) => new Map(lineFeatures(N, only(system), system).features.map((f) => [f.properties.id, f.properties]));
const marksOf = (system: keyof SystemsOn) => {
  const places = placesOf(system);
  return soloStops(N, system, MEASURED, (line) => places.get(line));
};
const named = (system: string, name: string) => N.stations.find((s) => s.system === system && s.name === name)!;

describe("what the page's network says of each station", () => {
  it("every line's stops are its own system's stations, in the network file's order", () => {
    const file = (raw as unknown as Network).systems.flatMap((s) => s.lines);
    for (const l of N.lines) {
      expect(l.stops.map((i) => N.stations[i].id), l.id).toEqual(file.find((f) => f.id === l.id)!.stops.map((s) => s.station));
      expect(l.stops.every((i) => N.stations[i].system === l.system)).toBe(true);
    }
  });
  it("a station is on every line whose stop list names it, at that list's metres", () => {
    const powell = named("muni", "Powell");
    expect(powell.on.map(([i]) => N.lines[i].name).sort()).toEqual(["J", "K", "L", "M", "N"]);
    for (const [i, alongM] of powell.on) expect(distance(powell.at, nearestPoint(i, alongM))).toBeLessThan(150);
  });
  it("a stop's two platforms are one station, so no system has two stations 60 m apart (#225)", () => {
    for (const system of SYSTEMS) {
      const mine = N.stations.filter((s) => s.system === system);
      for (const a of mine) for (const b of mine) if (a.id < b.id) expect(distance(a.at, b.at), `${a.name} and ${b.name}`).toBeGreaterThan(60);
    }
    // Castro's, Van Ness's and Church & Duboce's platforms are named differently in the feed, and are one station each.
    for (const name of ["Castro Station", "Van Ness Station", "Church St & Duboce Ave"]) expect(N.stations.filter((s) => s.system === "muni" && s.name === name), name).toHaveLength(1);
    // Neighbouring stops are not twins: they stay two stations, whatever the distance.
    expect(named("muni", "Judah St & 15th Ave").id).not.toBe(named("muni", "Judah St & 16th Ave").id);
  });
  it("a stop no stop list names (one only the other direction calls at) is on the lines running past it", () => {
    const unlisted = N.stations.filter((s) => !N.lines.some((l) => l.stops.includes(N.stations.indexOf(s))));
    // Only Muni has them, and few: a line's stop list is one direction's.
    expect(new Set(unlisted.map((s) => s.system))).toEqual(new Set(["muni"]));
    expect(unlisted.length).toBeLessThan(15);
    for (const s of unlisted) for (const [i, alongM] of s.on) expect(distance(s.at, nearestPoint(i, alongM)), s.name).toBeLessThan(60);
  });
  it("says where a rider can change systems, both ways round, by the rule that ranks a place to change", () => {
    const n = raw as unknown as Network;
    const change = changesOf(n);
    for (const [id, systems] of Object.entries(n.interchanges)) expect(change.get(id), id).toEqual(systems);
    expect(named("bart", "Millbrae BART").change).toEqual(["caltrain"]);
    expect(named("muni", "Embarcadero BART").change).toEqual(["bart", "ferry"]);
    expect(named("vta", "San Jose Diridon Station").change).toEqual(["caltrain", "rail"]);
    expect(named("muni", "Judah/La Playa/Ocean Beach").change).toEqual([]);
    // A place to change is rank 0 in the network file: the two never disagree.
    for (const s of N.stations) if (s.change.length) expect(s.rank, s.id).toBe(0);
    for (const s of N.stations) expect(s.change.includes(s.system), s.id).toBe(false);
  });
  it("each system's spacing is the median gap between stops that follow each other, two platforms of one stop aside", () => {
    expect(spacingOf([{ stops: [0, 300, 320, 900, 1900].map((alongM) => ({ alongM })) }])).toBe(580);
    expect(spacingOf([{ stops: [{ alongM: 0 }] }])).toBeUndefined();
    expect(Object.keys(N.spacing).sort()).toEqual([...SYSTEMS].sort());
  });
  it("nearestOn finds how far along a line a point beside it is", () => {
    const m = measure([[-122.4, 37.7], [-122.4, 37.8]]);
    const near = nearestOn(m, [-122.3995, 37.75]);
    expect(near.d).toBeGreaterThan(30);
    expect(near.d).toBeLessThan(60);
    expect(near.alongM / m.lengthM).toBeCloseTo(0.5, 2);
  });
});

function nearestPoint(line: number, alongM: number): LngLat {
  return pointAt(MEASURED.get(N.lines[line].id)!, alongM).at;
}

describe("a station's dots on its own lines", () => {
  it("one dot per line that stops there, with that line's place across the set", () => {
    const places = placesOf("muni");
    const powell = marksOf("muni").find((m) => m.id === named("muni", "Powell").id)!;
    expect(powell.dots.map((d) => d.line).sort()).toEqual(["muni:j", "muni:k", "muni:l", "muni:m", "muni:n"]);
    for (const d of powell.dots) expect(d.offset).toBe(places.get(d.line)!.offset);
    // Five different places across the subway: the dots sit side by side, 5 px apart.
    expect(new Set(powell.dots.map((d) => d.offset)).size).toBe(5);
  });
  it("for every system: each dot is on its line's shape, and every station has a mark", () => {
    for (const system of SYSTEMS.filter((id) => id !== "caltrain")) {
      const marks = marksOf(system);
      expect(marks.length).toBe(N.stations.filter((s) => s.system === system).length);
      for (const m of marks) for (const d of m.dots) expect(nearestOn(MEASURED.get(d.line)!, d.at).d, `${m.id} on ${d.line}`).toBeLessThan(1);
    }
    // Every station of a system whose stop lists name all its stations has a dot.
    for (const system of ["bart", "vta", "ferry", "rail"] as const) expect(marksOf(system).every((m) => m.dots.length > 0), system).toBe(true);
  });
  it("draws each dot as a piece of its line a given length long, along the line, carrying the line's offset and side", () => {
    const marks = marksOf("bart");
    const fc = soloDotFeatures(marks, () => true, 20);
    expect(fc.features.length).toBe(marks.reduce((n, m) => n + m.dots.length, 0));
    for (const f of fc.features.slice(0, 40)) {
      const [a, b] = f.geometry.coordinates;
      expect(distance(a, b)).toBeCloseTo(20, 0);
      const m = marks.find((x) => x.id === f.properties.id)!, d = m.dots.find((x) => x.line === f.properties.line)!;
      expect(distance([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d.at)).toBeLessThan(0.5);
      expect(f.properties).toMatchObject({ system: "bart", rank: m.rank, offset: d.offset, side: d.side });
    }
    expect(soloDotFeatures(marks, (rank) => rank === 0, 20).features.every((f) => f.properties.rank === 0)).toBe(true);
  });
  it("a dot is drawn its line's offset to the right of the line: 5 px a place, 4 more for its side close in", () => {
    const d = { line: "x", at: [-122.4, 37.7] as LngLat, bearing: 0, offset: 2, side: 1 };
    // Northbound: right is east.
    expect(dotAt(d, false, 10)[0]).toBeGreaterThan(d.at[0]);
    expect(distance(d.at, dotAt(d, false, 10))).toBeCloseTo(100, 0);
    expect(distance(d.at, dotAt(d, true, 10))).toBeCloseTo(140, 0);
    expect(dotAt({ ...d, offset: 0, side: 0 }, true, 10)).toEqual(d.at);
  });
  it("a name hangs from the middle of its dots, further out the wider they spread", () => {
    const marks = marksOf("muni");
    const powell = marks.find((m) => m.id === named("muni", "Powell").id)!;
    const one = marks.find((m) => m.dots.length === 1 && m.dots[0].offset === 0) ?? marks.find((m) => m.dots.length === 1)!;
    const wide = namePlace(powell, false, 10)!;
    // Five lines, 5 px apart: the outer dots are 10 px from the middle, at 11 px an em.
    expect(wide.pad).toBeCloseTo(NAME_PAD_EM + 10 / 11, 1);
    expect(namePlace(one, false, 10)!.pad).toBe(NAME_PAD_EM);
    expect(namePlace({ ...one, dots: [] }, false, 10)).toBeUndefined();
  });
});

describe("stopFeatures with one system on", () => {
  it("shows by the system's own spacing", () => {
    const row = soloShows(N, "muni")!;
    const at = (zoom: number) => stopFeatures(N, only("muni"), zoom).features;
    expect(at(15).length).toBe(N.stations.filter((s) => s.system === "muni").length);
    expect(at(8).every((f) => f.properties.rank === 0)).toBe(true);
    expect(new Set(at(row.mark[1]).map((f) => f.properties.rank))).toEqual(new Set([0, 1]));
    expect(new Set(at(row.mark[2]).map((f) => f.properties.rank))).toEqual(new Set([0, 1, 2]));
    // With another system on as well, the same stations show.
    expect(stopFeatures(N, { ...only("muni"), bart: true }, 15).features.filter((f) => f.properties.system === "muni").length).toBe(N.stations.filter((s) => s.system === "muni").length);
  });
  it("a placed station takes the place and the distance given, and says its mark is drawn on its lines", () => {
    const powell = named("muni", "Powell");
    const f = stopFeatures(N, only("muni"), 15, (id) => (id === powell.id ? { at: [1, 2], pad: 1.6 } : undefined)).features;
    expect(f.find((x) => x.properties.id === powell.id)).toMatchObject({ geometry: { coordinates: [1, 2] }, properties: { pad: 1.6, solo: true } });
    expect(f.filter((x) => x.properties.solo).length).toBe(1);
  });
  it("Caltrain alone, or a network file with no spacing, keeps Caltrain's row", () => {
    expect(soloShows(N, "caltrain")).toBeUndefined();
    expect(soloShows(N, null)).toBeUndefined();
    expect(soloShows({ ...N, spacing: {} }, "muni")).toBeUndefined();
  });
});

describe("withoutLines (WP32)", () => {
  it("drops a switched-off line's dots, and a station left with none", () => {
    const marks = marksOf("bart");
    const oak = named("bart", "Oak").id, coliseum = named("bart", "Oakland Coliseum BART").id;
    const kept = withoutLines(marks, new Set(["bart:grey"]));
    expect(kept.some((m) => m.id === oak), "Oak is on the Grey line alone").toBe(false);
    const c = kept.find((m) => m.id === coliseum)!;
    expect(c.dots.map((d) => d.line)).not.toContain("bart:grey");
    expect(c.dots.length).toBe(marks.find((m) => m.id === coliseum)!.dots.length - 1);
    for (const m of kept) for (const d of m.dots) expect(d.line).not.toBe("bart:grey");
  });
  it("nothing off gives the same marks back", () => {
    const marks = marksOf("muni");
    expect(withoutLines(marks, new Set())).toBe(marks);
  });
});
