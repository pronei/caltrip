import { describe, expect, it } from "vitest";
import { defaults, isUsual, load, save, solo, STORAGE_KEY, systemsLabel, type SystemsOn } from "./systems";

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
