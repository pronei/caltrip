import { describe, expect, it } from "vitest";
import rawNetwork from "../generated/network.json";
import { changesOf, checkLayout, layout, type Layout } from "../diagram/index.ts";
import type { Network } from "../src/network/index.ts";

const network = rawNetwork as unknown as Network;
const clone = (): Layout => structuredClone(layout);

describe("diagram layout", () => {
  it("the committed layout passes every check against network.json", () => {
    expect(checkLayout(layout, network)).toEqual([]);
  });

  it("places every served station and lists only unserved stations in omitted", () => {
    const served = new Set(network.systems.flatMap((s) => s.lines.flatMap((l) => l.stops.map((x) => x.station))));
    const all = network.systems.flatMap((s) => s.stations.map((x) => x.id));
    expect(Object.keys(layout.stations).sort()).toEqual([...served].sort());
    expect(Object.keys(layout.omitted).sort()).toEqual(all.filter((id) => !served.has(id)).sort());
  });

  it("fails naming the id when a served station is taken out of the layout", () => {
    const broken = clone();
    delete broken.stations["millbrae"];
    const problems = checkLayout(broken, network);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((p) => p.includes("millbrae") && /missing/i.test(p))).toBe(true);
  });

  it("fails naming the id when a station the network file lacks is added", () => {
    const broken = clone();
    broken.stations["bart:made-up-station"] = { at: [10, 10], name: "E" };
    const problems = checkLayout(broken, network);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((p) => p.includes("bart:made-up-station") && /not in network\.json/i.test(p))).toBe(true);
  });

  it("fails when a line is missing or unknown", () => {
    const missingLine = clone();
    delete missingLine.lines["bart:grey"];
    expect(checkLayout(missingLine, network).some((p) => p.includes("bart:grey"))).toBe(true);

    const extraLine = clone();
    extraLine.lines["bart:pink"] = { path: ["bart:oak", "bart:oakland-coliseum-bart"] };
    expect(checkLayout(extraLine, network).some((p) => p.includes("bart:pink"))).toBe(true);
  });

  it("enforces eight directions on line runs and ties", () => {
    const broken = clone();
    // Move bart:oak off the horizontal/vertical/45° axis from bart:oakland-coliseum-bart
    const coliseum = broken.stations["bart:oakland-coliseum-bart"]!.at;
    broken.stations["bart:oak"] = { at: [coliseum[0] + 5, coliseum[1] + 2], name: "E" };
    const problems = checkLayout(broken, network);
    expect(problems.some((p) => p.includes("bart:grey") && /45°/.test(p))).toBe(true);
  });

  it("rejects two stations sharing a cell", () => {
    const broken = clone();
    broken.stations["bart:oak"]!.at = [...broken.stations["bart:oakland-coliseum-bart"]!.at];
    const problems = checkLayout(broken, network);
    expect(problems.some((p) => p.includes("share cell") && p.includes("bart:oak"))).toBe(true);
  });

  it("takes a whole wrap of 4 or more characters and rejects any other", () => {
    for (const wrap of [0, 3, 12.5, "12"]) {
      const broken = clone();
      (broken.stations["bart:embarcadero-bart"] as { wrap?: unknown }).wrap = wrap;
      expect(checkLayout(broken, network).some((p) => p.includes("bart:embarcadero-bart") && /invalid wrap/.test(p))).toBe(true);
    }
    const fine = clone();
    fine.stations["bart:embarcadero-bart"]!.wrap = 4;
    expect(checkLayout(fine, network)).toEqual([]);
  });

  it("rejects a stroke passing through a station it does not stop at", () => {
    const broken = clone();
    // Put a non-stop station directly on bart:grey between oakland-coliseum-bart and oak
    const a = broken.stations["bart:oakland-coliseum-bart"]!.at;
    const b = broken.stations["bart:oak"]!.at;
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    broken.stations["ferry:7216"]!.at = mid;
    const problems = checkLayout(broken, network);
    expect(problems.some((p) => p.includes("bart:grey") && p.includes("ferry:7216") && /passes through non-stop/i.test(p))).toBe(true);
  });

  it("rejects stops out of network.json order", () => {
    const broken = clone();
    broken.lines["bart:grey"]!.path = [...broken.lines["bart:grey"]!.path].reverse();
    const problems = checkLayout(broken, network);
    expect(problems.some((p) => p.includes("bart:grey") && /do not match network\.json in order/i.test(p))).toBe(true);
  });

  it("rejects a join or tie without a mutual-nearest connection in the data", () => {
    // 1. Completely unrelated stations
    const badJoin = clone();
    badJoin.joins.push({ stations: ["palo-alto", "bart:oak"], name: "palo-alto" });
    expect(checkLayout(badJoin, network).some((p) => p.includes("palo-alto") && p.includes("bart:oak"))).toBe(true);

    const badTie = clone();
    badTie.ties.push({ stations: ["palo-alto", "bart:oak"], via: [[128, 78]] });
    expect(checkLayout(badTie, network).some((p) => p.includes("palo-alto") && p.includes("bart:oak"))).toBe(true);

    // 2. One-way nearest only: Union Square/Market St (muni:17874) is 294 m from bart:powell,
    //    but bart:powell's nearest Muni station is muni:powell (0 m), not muni:17874.
    const oneWayTie = clone();
    oneWayTie.ties.push({ stations: ["muni:17874", "bart:powell"] });
    const oneWayProblems = checkLayout(oneWayTie, network);
    expect(oneWayProblems.some((p) => p.includes("muni:17874") && p.includes("bart:powell") && /nearest muni station/i.test(p))).toBe(true);
  });

  it("rejects omitted disagreeing with stations on no line", () => {
    const missingOmitted = clone();
    const firstOmitted = Object.keys(missingOmitted.omitted)[0]!;
    delete missingOmitted.omitted[firstOmitted];
    expect(checkLayout(missingOmitted, network).some((p) => p.includes(firstOmitted) && /omitted/i.test(p))).toBe(true);

    const blankReason = clone();
    blankReason.omitted[firstOmitted] = "   ";
    expect(checkLayout(blankReason, network).some((p) => p.includes(firstOmitted) && /reason/i.test(p))).toBe(true);

    const servedOmitted = clone();
    servedOmitted.omitted["millbrae"] = "not actually omitted";
    expect(checkLayout(servedOmitted, network).some((p) => p.includes("millbrae") && /omitted/i.test(p))).toBe(true);
  });

  it("computes changesOf consistent with network interchanges", () => {
    const ch = changesOf(network);
    for (const [id, systems] of Object.entries(network.interchanges)) {
      expect(ch.get(id)).toEqual(systems);
    }
  });
});
