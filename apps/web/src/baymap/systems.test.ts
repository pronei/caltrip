import { describe, expect, it } from "vitest";
import type { SystemId } from "@caltrip/data/network";
import { drawnLines, LINES_KEY, loadLines, saveLines, switched, type Drawn, type LinesBySystem, type Switched } from "./lineSwitch";
import { defaults, isUsual, load, newlyOffScreen, save, solo, STORAGE_KEY, systemsLabel, type SystemsOn } from "./systems";

const store = (v: string) => ({ getItem: (k: string) => (k === STORAGE_KEY ? v : null) });
const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };

describe("systems", () => {
  it("ferries and regional rail are off at first", () => {
    expect(defaults()).toEqual({ caltrain: true, bart: true, vta: true, muni: true, ferry: false, rail: false });
  });
  it("storage that throws, is missing, holds junk, or names an unknown system gives the defaults", () => {
    const throws = { getItem() { throw new Error("blocked"); } };
    for (const s of [undefined, throws, store("not json"), store("[1,2]"), store("null"), store("7"), store('{"bart":"yes","subway":true}')]) expect(load(s)).toEqual(defaults());
    expect(load({ getItem: () => null })).toEqual(defaults());
  });
  it("keeps what was saved and fills in systems added since", () => {
    expect(load(store('{"bart":false,"ferry":true}'))).toEqual({ ...defaults(), bart: false, ferry: true });
  });
  it("saves what is on, under its key, and never throws", () => {
    const saved: Record<string, string> = {};
    save({ setItem: (k, v) => void (saved[k] = v) }, { ...defaults(), muni: false });
    expect(load(store(saved[STORAGE_KEY]))).toEqual({ ...defaults(), muni: false });
    expect(() => save({ setItem() { throw new Error("full"); } }, defaults())).not.toThrow();
    expect(() => save(undefined, defaults())).not.toThrow();
  });
  it("one system on is solo", () => {
    expect(solo({ ...allOff, bart: true })).toBe("bart");
    expect(solo(defaults())).toBeNull();
    expect(solo(allOff)).toBeNull();
  });
  it("the usual set is the defaults, and only them", () => {
    expect(isUsual(defaults())).toBe(true);
    expect(isUsual({ ...defaults(), ferry: true })).toBe(false);
    expect(isUsual({ ...defaults(), caltrain: false })).toBe(false);
    expect(isUsual(allOff)).toBe(false);
  });
  it("labels the Systems button by the set", () => {
    expect(systemsLabel(defaults())).toEqual({ text: "Systems", count: null, label: "Systems" });
    expect(systemsLabel({ ...defaults(), ferry: true })).toEqual({ text: "Systems", count: "5 of 6", label: "Systems, 5 of 6 on the map" });
    expect(systemsLabel({ ...allOff, bart: true })).toEqual({ text: "Systems", count: "1 of 6", label: "Systems, 1 of 6 on the map" });
    expect(systemsLabel({ ...defaults(), muni: false, ferry: true })).toEqual({ text: "Systems", count: "4 of 6", label: "Systems, 4 of 6 on the map" });
    expect(systemsLabel(allOff)).toEqual({ text: "Systems", count: "none on", label: "Systems, none on the map" });
  });
  it("all off is a choice like any other, kept for the next visit", () => {
    const saved: Record<string, string> = {};
    save({ setItem: (k, v) => void (saved[k] = v) }, allOff);
    expect(load(store(saved[STORAGE_KEY]))).toEqual(allOff);
  });
});

describe("newlyOffScreen", () => {
  const at: [number, number][] = [[-122.4, 37.6]];
  const was = defaults();
  const next = { ...was, ferry: true, rail: true };
  const offScreen = () => false;

  it("a system just switched on with none of its lines in view offers Show it", () => {
    expect(newlyOffScreen(next, was, { empty: [], extents: { ferry: at, rail: at }, onScreen: offScreen })).toEqual(["ferry", "rail"]);
  });
  it("one with no extent points inside the ring has nothing to show, so it isn't listed", () => {
    expect(newlyOffScreen(next, was, { empty: [], extents: { ferry: at, rail: [] }, onScreen: offScreen })).toEqual(["ferry"]);
    expect(newlyOffScreen(next, was, { empty: [], extents: { ferry: at }, onScreen: offScreen })).toEqual(["ferry"]);
  });
  it("nor one in view, one with no lines this week, or one that was already on", () => {
    expect(newlyOffScreen(next, was, { empty: [], extents: { ferry: at, rail: at }, onScreen: (id) => id === "ferry" })).toEqual(["rail"]);
    expect(newlyOffScreen(next, was, { empty: ["rail"], extents: { ferry: at, rail: at }, onScreen: offScreen })).toEqual(["ferry"]);
    expect(newlyOffScreen(next, { ...was, ferry: true }, { empty: [], extents: { ferry: at, rail: at }, onScreen: offScreen })).toEqual(["rail"]);
  });
});

describe("lines, one by one, in step with their systems", () => {
  const ids = (...xs: string[]) => xs.map((id) => ({ id }));
  const LINES: LinesBySystem = {
    caltrain: ids("caltrain"),
    bart: ids(...["blue", "green", "grey", "orange", "red", "yellow"].map((c) => `bart:${c}`)),
    vta: ids("vta:blue-line", "vta:green-line"),
    ferry: ids("ferry:aisf", "ferry:lssf"),
  };
  const BART = LINES.bart!.map((l) => l.id);
  const systemOf = (line: string) => (Object.keys(LINES) as SystemId[]).find((s) => LINES[s]!.some((l) => l.id === line))!;
  const all: Drawn = { systems: defaults(), off: new Set() };
  // "usual" is "Show the usual systems", as islands/BayMap.tsx › onUsual puts it: the defaults with every line.
  type Step = Switched | "usual";
  const go = (d: Drawn, ...es: Step[]) => es.reduce<Drawn>((was, e) => (e === "usual" ? { systems: defaults(), off: new Set() } : switched(was, e, LINES)), d);
  const line = (id: string, on: boolean): Switched => ({ id, on });
  const sys = (id: SystemId, on: boolean): Switched => ({ id, on });
  const offOf = (d: Drawn) => [...d.off].sort();
  const bartDrawn = (d: Drawn) => [...drawnLines(d, LINES)].filter((id) => id.startsWith("bart:"));

  it("all on: one line off leaves the system on with the rest drawn", () => {
    const d = go(all, line("bart:green", false));
    expect(d.systems.bart).toBe(true);
    expect(offOf(d)).toEqual(["bart:green"]);
    expect(bartDrawn(d)).toEqual(BART.filter((id) => id !== "bart:green"));
  });
  it("some off: another off, and one back on", () => {
    const some = go(all, line("bart:green", false), line("bart:red", false));
    expect(offOf(some)).toEqual(["bart:green", "bart:red"]);
    const back = go(some, line("bart:green", true));
    expect(back.systems.bart).toBe(true);
    expect(offOf(back)).toEqual(["bart:red"]);
  });
  it("the last line off switches the system off, and its lines are forgotten", () => {
    const d = go(all, ...BART.map((id) => line(id, false)));
    expect(d.systems.bart).toBe(false);
    expect(d.off.size).toBe(0);
    expect(bartDrawn(d)).toEqual([]);
  });
  it("a line on while its system is off switches the system on with that line alone", () => {
    const d = go(all, sys("bart", false), line("bart:green", true));
    expect(d.systems.bart).toBe(true);
    expect(bartDrawn(d)).toEqual(["bart:green"]);
    // From the last line off, the same.
    expect(go(all, ...BART.map((id) => line(id, false)), line("bart:green", true))).toEqual(d);
  });
  it("a line off while its system is off changes nothing", () => {
    const off = go(all, sys("bart", false));
    expect(go(off, line("bart:green", false))).toEqual(off);
  });
  it("the system's own switch gives every line from each state, or switches it off", () => {
    const states = [all, go(all, line("bart:green", false)), go(all, sys("bart", false), line("bart:green", true)), go(all, sys("bart", false))];
    for (const from of states) {
      const on = go(from, sys("bart", true));
      expect(on.systems.bart).toBe(true);
      expect(bartDrawn(on)).toEqual(BART);
      const off = go(from, sys("bart", false));
      expect(off.systems.bart).toBe(false);
      expect(bartDrawn(off)).toEqual([]);
      expect(offOf(off)).toEqual([]);
    }
  });
  it("one system's switch leaves another's lines as they are", () => {
    expect(offOf(go(all, line("vta:blue-line", false), sys("bart", false), sys("bart", true)))).toEqual(["vta:blue-line"]);
  });
  it("the usual systems: the usual four, every line on; isUsual is true only then", () => {
    const d = go(all, line("bart:green", false), sys("ferry", true), sys("muni", false), "usual");
    expect(d).toEqual({ systems: defaults(), off: new Set() });
    expect(isUsual(d.systems, d.off)).toBe(true);
    expect(isUsual(defaults(), new Set(["bart:green"]))).toBe(false);
    // The Systems button counts systems, as now.
    expect(systemsLabel(go(all, line("bart:green", false)).systems)).toEqual({ text: "Systems", count: null, label: "Systems" });
  });
  it("a system is never on with nothing drawn, and nothing is kept off of a system that is off, whatever the order", () => {
    const steps: Step[] = [line("bart:green", false), sys("bart", true), line("bart:red", true), sys("bart", false), line("bart:blue", true), line("bart:blue", false), "usual", ...BART.map((id) => line(id, false))];
    let d = all;
    for (let i = 0; i < 60; i++) {
      d = go(d, steps[(i * 5) % steps.length]);
      for (const id of ["bart", "vta", "ferry"] as const) if (d.systems[id]) expect(LINES[id]!.some((l) => !d.off.has(l.id))).toBe(true);
      for (const id of d.off) expect(d.systems[systemOf(id)]).toBe(true);
    }
  });
  it("a press that changes no system keeps the systems it was given, so the island frames the Bay only when they change", () => {
    const some = go(all, line("bart:green", false));
    expect(some.systems).toBe(all.systems);
    expect(go(some, line("bart:green", true)).systems).toBe(all.systems);
    expect(go(all, sys("bart", false)).systems).not.toBe(all.systems);
  });
  it("an unknown line changes nothing", () => {
    expect(go(all, line("bart:purple", false))).toEqual(all);
  });

  describe("storage", () => {
    const lstore = (v: string) => {
      const s = { v, getItem: (k: string) => (k === LINES_KEY ? s.v : null), setItem: (k: string, to: string) => void (k === LINES_KEY && (s.v = to)) };
      return s;
    };
    it("keeps the lines switched off under their key", () => {
      const saved: Record<string, string> = {};
      saveLines({ setItem: (k, v) => void (saved[k] = v) }, new Set(["bart:green", "vta:blue-line"]));
      expect(JSON.parse(saved[LINES_KEY])).toEqual(["bart:green", "vta:blue-line"]);
      expect([...loadLines(lstore(saved[LINES_KEY]), LINES, defaults())].sort()).toEqual(["bart:green", "vta:blue-line"]);
    });
    it("blocked, missing or odd storage gives every line on; saving never throws", () => {
      const throws = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
      for (const s of [undefined, throws, lstore("not json"), lstore("{}"), lstore("null"), lstore("7"), lstore('"bart:green"')]) expect(loadLines(s, LINES, defaults()).size).toBe(0);
      expect(() => saveLines({ setItem() { throw new Error("full"); } }, new Set(["bart:green"]))).not.toThrow();
      expect(() => saveLines(undefined, new Set())).not.toThrow();
    });
    it("drops a line the data has lost, anything not a string, and a line of a system that is off", () => {
      expect([...loadLines(lstore('["bart:green","bart:purple",3,"ferry:aisf"]'), LINES, defaults())]).toEqual(["bart:green"]);
    });
    it("a saved set holding every line of a system keeps that system's lines on", () => {
      expect(loadLines(lstore(JSON.stringify(BART)), LINES, defaults()).size).toBe(0);
    });
    it("a line the data gains later starts on", () => {
      const more = { ...LINES, bart: [...LINES.bart!, { id: "bart:purple" }] };
      expect([...loadLines(lstore('["bart:green"]'), more, defaults())]).toEqual(["bart:green"]);
    });
    it("a system switched before the rule came loses its saved lines, as its switch would have; the others keep theirs", () => {
      // Saved: BART's Green and VTA's Blue off. Before the chunk, BART's plain switch turns it off: the systems saved by
      // then differ from those loaded for BART alone.
      const s = lstore('["bart:green","vta:blue-line"]');
      const now = { ...defaults(), bart: false };
      expect([...loadLines(s, LINES, defaults(), now)]).toEqual(["vta:blue-line"]);
      expect(JSON.parse(s.v)).toEqual(["vta:blue-line"]);
      // Switched on again by then: on with every line, Green's entry gone from the device too.
      const back = lstore('["bart:green","vta:blue-line"]');
      expect([...loadLines(back, LINES, { ...defaults(), bart: false }, defaults())]).toEqual(["vta:blue-line"]);
      expect(JSON.parse(back.v)).toEqual(["vta:blue-line"]);
      // Nothing switched: the device is left as it was.
      const same = lstore('["bart:green","bart:purple"]');
      expect([...loadLines(same, LINES, defaults(), defaults())]).toEqual(["bart:green"]);
      expect(same.v).toBe('["bart:green","bart:purple"]');
    });
  });
});
