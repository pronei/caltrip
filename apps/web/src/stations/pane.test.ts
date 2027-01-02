import { describe, expect, it } from "vitest";
import type { ListStation, StationsList } from "../lib/stationsList";
import { addressWith, plainClick, stationFromAddress } from "./pane";

const station = (id: string, system: ListStation["system"]): ListStation => ({ id, system, name: id, href: "/", change: [] });
const list: StationsList = { built: "2026-12-21", systems: [], prefix: "", lines: [], stations: [station("san-francisco", "caltrain"), station("millbrae", "caltrain"), station("bart:shared", "bart")] };

describe("the pane's address", () => {
  it("reads the station from the address, and nothing from one that names none", () => {
    expect(list.stations[stationFromAddress("?station=millbrae", list)!]!.id).toBe("millbrae");
    expect(list.stations[stationFromAddress("?q=san&station=bart%3Ashared", list)!]!.id).toBe("bart:shared");
    expect(stationFromAddress("?station=san-francisco", list), "the first station is index 0, not nothing").toBe(0);
    for (const bad of ["", "?station=", "?station=millbra", "?station=bart:"]) expect(stationFromAddress(bad, list)).toBeNull();
  });
  it("sets and clears the station, keeping what else the address holds", () => {
    expect(addressWith("?q=san", "millbrae")).toBe("?q=san&station=millbrae");
    expect(addressWith("?q=san&station=millbrae", null)).toBe("?q=san");
    expect(addressWith("?station=millbrae", null)).toBe("");
    expect(addressWith("?station=millbrae", "bart:shared"), "an id reads as it is written").toBe("?station=bart:shared");
  });
});

describe("plainClick", () => {
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  it("only an unmodified primary click opens the pane", () => {
    expect(plainClick(click)).toBe(true);
    for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(plainClick({ ...click, [k]: true })).toBe(false);
    expect(plainClick({ ...click, button: 1 })).toBe(false);
  });
});
