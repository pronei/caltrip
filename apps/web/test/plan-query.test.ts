// #100: Plan honours a lone ?from= or ?to= (the "Plan from here" / "Plan to here" links on Stations send one end).
import { describe, expect, it } from "vitest";
import { planPair } from "../src/lib/places";

const ids = ["san-francisco", "22nd-street", "palo-alto", "san-jose-diridon", "gilroy"];
const base = { from: "san-francisco", to: "palo-alto" };
const plan = (search: string, saved = base) => planPair(new URLSearchParams(search), ids, saved);

describe("planPair", () => {
  it("takes both ends when both are valid and different", () => {
    expect(plan("from=gilroy&to=22nd-street")).toEqual({ from: "gilroy", to: "22nd-street" });
  });

  it("sets a lone from and keeps the other end from the base pair", () => {
    expect(plan("from=gilroy")).toEqual({ from: "gilroy", to: "palo-alto" });
  });

  it("sets a lone to and keeps the other end from the base pair", () => {
    expect(plan("to=gilroy")).toEqual({ from: "san-francisco", to: "gilroy" });
  });

  it("swaps when the lone end would equal the kept one", () => {
    expect(plan("from=palo-alto")).toEqual({ from: "palo-alto", to: "san-francisco" });
    expect(plan("to=san-francisco")).toEqual({ from: "palo-alto", to: "san-francisco" });
  });

  it("treats an unknown end as absent", () => {
    expect(plan("from=gilroy&to=nowhere")).toEqual({ from: "gilroy", to: "palo-alto" });
    expect(plan("from=nowhere&to=gilroy")).toEqual({ from: "san-francisco", to: "gilroy" });
  });

  it("changes nothing for no usable end, or both ends the same", () => {
    for (const q of ["", "from=nowhere&to=nowhere", "from=gilroy&to=gilroy", "at=2026-10-22T08:00:00Z"]) expect(plan(q)).toBe(base);
  });
});
