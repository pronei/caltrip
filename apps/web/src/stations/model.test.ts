import { describe, expect, it } from "vitest";
import { SYSTEMS } from "@caltrip/data/network";
import type { ListLine, ListStation, StationsList } from "../lib/stationsList";
import { groupsOf, hit, linesOf, match, onlyMatch, sectionsOf, tally, type Filter } from "./model";

const st = (id: string, system: ListStation["system"], name: string): ListStation => ({ id, system, name, href: "#", change: [] });
const ln = (id: string, system: ListLine["system"], label: string, stops: number[]): ListLine => ({ id, system, label, said: label, color: "#000000", ends: "A to B", stops });
const list: StationsList = {
  built: "2026-12-21", systems: [...SYSTEMS], prefix: "",
  stations: [st("san-francisco", "caltrain", "San Francisco"), st("millbrae", "caltrain", "Millbrae"), st("bart:shared", "bart", "San Leandro"), st("bart:daly", "bart", "Daly City"), st("bart:berryessa", "bart", "Berryessa"), st("bart:loose", "bart", "San Nowhere")],
  lines: [ln("caltrain", "caltrain", "Caltrain", [0, 1]), ln("bart:green", "bart", "Green", [4, 2]), ln("bart:red", "bart", "Red", [2, 3])],
};
const f = (x: Partial<Filter> = {}): Filter => ({ q: "", system: "all", off: new Set(), ...x });
const titles = (x: Partial<Filter>) => groupsOf(list, f(x)).map((g) => g.title);

describe("groupsOf", () => {
  it("lists a station under each of its lines, and a stop on no line's list last in its system", () => {
    const g = groupsOf(list, f());
    expect(g.map((x) => x.title)).toEqual(["Caltrain", "Green", "Red", "Other stations"]);
    expect(g.filter((x) => x.rows.some((r) => list.stations[r.station]!.id === "bart:shared"))).toHaveLength(2);
    expect(g[1]).toMatchObject({ key: "g|bart:green", line: 1, note: "A to B", rows: [{ key: "bart:green|bart:berryessa", station: 4 }, { key: "bart:green|bart:shared", station: 2 }] });
    expect(g[3]).toMatchObject({ key: "g|loose|bart", system: "bart", line: null, rows: [{ key: "loose|bart:loose", station: 5 }] });
    expect(tally(list, g)).toEqual({ shown: 6, total: 6, words: "6 in all" });
  });
  it("narrows by system and by lines switched off", () => {
    expect(titles({ system: "bart", off: new Set(["bart:red"]) })).toEqual(["Green", "Other stations"]);
    expect(titles({ system: "caltrain" })).toEqual(["Caltrain"]);
  });
  it("is empty with every line of a system off and no stop of its own left over", () => {
    expect(titles({ system: "caltrain", off: new Set(["caltrain"]) })).toEqual([]);
    expect(titles({ system: "caltrain", off: new Set(["caltrain"]), q: "san" })).toEqual([]);
  });
  it("narrows by text in every system, and drops a group with no row left", () => {
    const g = groupsOf(list, f({ q: " SAN " }));
    expect(g.map((x) => x.rows.map((r) => list.stations[r.station]!.name))).toEqual([["San Francisco"], ["San Leandro"], ["San Leandro"], ["San Nowhere"]]);
    expect(tally(list, g)).toEqual({ shown: 3, total: 6, words: "of 6" });
  });
  it("matches nothing for marks no name has, and everything for spaces", () => {
    expect(titles({ q: "(" })).toEqual([]);
    expect(titles({ q: "  " })).toHaveLength(4);
  });
  it("a line switched off never hides the loose group, and a text can", () => {
    expect(groupsOf(list, f({ off: new Set(["bart:red"]) })).at(-1)!.key).toBe("g|loose|bart");
    expect(titles({ q: "millbrae" })).toEqual(["Caltrain"]);
  });
});
describe("sectionsOf", () => {
  const of = (x: Partial<Filter> = {}, l = list) => sectionsOf(l, groupsOf(l, f(x)));
  it("puts a system's lines under it, each of its stations counted once", () => {
    expect(of().map((x) => [x.system, x.stations, x.note, x.groups.map((g) => g.title)])).toEqual([
      ["caltrain", 2, "A to B", ["Caltrain"]],
      ["bart", 4, "2 lines", ["Green", "Red", "Other stations"]],
    ]);
  });
  it("lets a system's one line hang straight under it, and no line of a system that has more", () => {
    expect(of().map((x) => x.solo)).toEqual([true, false]);
    expect(of({ q: "berryessa" }).map((x) => x.solo)).toEqual([false]);
  });
  it("says how many of its lines are listed when some are not", () => {
    expect(of({ off: new Set(["bart:red"]) })[1]!.note).toBe("1 of 2 lines");
    expect(of({ q: "daly" })).toMatchObject([{ system: "bart", stations: 1, note: "1 of 2 lines" }]);
  });
  it("keeps a stop on no line's list in its own system, before the next system", () => {
    const more = { ...list, stations: [...list.stations, st("ferry:a", "ferry", "Pier A")], lines: [...list.lines, ln("ferry:x", "ferry", "X", [6])] };
    expect(groupsOf(more, f()).map((g) => g.key)).toEqual(["g|caltrain", "g|bart:green", "g|bart:red", "g|loose|bart", "g|ferry:x"]);
    expect(of({}, more)[2]).toMatchObject({ note: "A to B", solo: true });
  });
});
describe("hit", () => {
  it("marks the match on the letters as written, accents folded, and survives marks", () => {
    expect(hit("San José Diridon", "jose")).toEqual(["San ", "José", " Diridon"]);
    expect(hit("San Jose\u0301 Diridon", "jose")).toEqual(["San ", "Jose\u0301", " Diridon"]);
    expect(hit("San Jose Diridon", "san josé")).toEqual(["", "San Jose", " Diridon"]);
    expect(hit("4th & King", "& k")).toEqual(["4th ", "& K", "ing"]);
    expect(hit("4th & King", "4th king")).toEqual(["", "4th & King", ""]);
    expect(hit("Children's Discovery", "childrens d")).toEqual(["", "Children's D", "iscovery"]);
    expect(hit("Millbrae", "(")).toBeNull();
    expect(hit("Millbrae", "")).toBeNull();
    expect(hit("Millbrae", "xyz")).toBeNull();
  });
});
it("linesOf gives a system's lines in order", () => {
  expect(linesOf(list, "bart")).toEqual([1, 2]);
  expect(linesOf(list, "ferry")).toEqual([]);
});
describe("onlyMatch", () => {
  const of = (q: string, l = list) => onlyMatch(l, groupsOf(l, f({ q })))?.id;
  it("is the one station left, however many lines list it", () => {
    expect(of("millbrae")).toBe("millbrae");
    expect(of("leandro")).toBe("bart:shared");
    expect(of("san")).toBeUndefined();
    expect(of("zzz")).toBeUndefined();
  });
  const twin = (change: ListStation["change"], back: ListStation["change"]) => ({
    ...list,
    stations: list.stations.map((s) => (s.id === "bart:daly" ? { ...s, name: "Millbrae", change } : s.id === "millbrae" ? { ...s, change: back } : s)),
  });
  it("is the first of several at one place: Millbrae is Caltrain's and BART's", () => {
    expect(of("millbr", twin(["caltrain"], ["bart"]))).toBe("millbrae");
  });
  it("is none of several places that only share a name, as two cities' Civic Centers do", () => {
    expect(of("millbr", twin([], []))).toBeUndefined();
  });
  it("is none where only one of the two has the other's system near: Great America's rail and light rail stations", () => {
    expect(of("millbr", twin(["caltrain"], []))).toBeUndefined();
    expect(of("millbr", twin([], ["bart"]))).toBeUndefined();
  });
});

describe("match", () => {
  const millbrae = { ...st("bart:millbrae", "bart", "Millbrae") };
  it("is the name's own match first", () => {
    expect(match(millbrae, "mill")).toEqual(["", "Mill", "brae"]);
    expect(match(st("x", "ferry", "Ferry Terminal"), "ferry terminal")).toEqual(["", "Ferry Terminal", ""]);
  });
  it("lets the system and the word for a station be typed beside the name", () => {
    for (const q of ["millbrae bart", "BART Millbrae", "millbrae station", "millbrae bart station"]) expect(match(millbrae, q), q).toEqual(["", "Millbrae", ""]);
    expect(match(millbrae, "millbrae caltrain")).toBeNull();
    expect(match(st("x", "vta", "Diridon"), "diridon light rail")).toEqual(["", "Diridon", ""]);
  });
  it("needs some of the name: a system's word alone finds nothing by it", () => {
    for (const q of ["bart", "station", "bart station", "(", ""]) expect(match(millbrae, q), q).toBeNull();
  });
  it("narrows the groups too", () => {
    expect(groupsOf(list, f({ q: "san leandro bart" })).every((g) => g.rows.every((r) => list.stations[r.station]!.id === "bart:shared"))).toBe(true);
    expect(groupsOf(list, f({ q: "san leandro bart" })).length).toBeGreaterThan(0);
  });
});
