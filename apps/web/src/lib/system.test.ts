import { describe, expect, it } from "vitest";
import { COMING, regionAt } from "./region";
import { comeNext, homeSystem, isSystem, listWords, SYSTEM_KEY, systemFacts, systemHref, systemInWords, systemLinesLabel } from "./system";

const BAY = regionAt("/");

describe("a system's address and facts", () => {
  it("Caltrain's page is the root; from another system's page the link says so", () => {
    expect(systemHref(BAY, "caltrain", "caltrain")).toBe("/");
    expect(systemHref(BAY, "caltrain", "bart")).toBe("/?system=caltrain");
    expect(systemHref(BAY, "bart", "caltrain")).toBe("/systems/bart/");
    expect(systemHref(BAY, "ferry", "bart")).toBe("/systems/ferry/");
  });
  it("words each system's facts in its own nouns", () => {
    expect(systemFacts("bart", { lines: 6, stations: 50 })).toBe("6 lines · 50 stations");
    expect(systemFacts("muni", { lines: 6, stations: 124 })).toBe("6 lines · 124 stops");
    expect(systemFacts("ferry", { lines: 12, stations: 15 })).toBe("12 routes · 15 terminals");
    expect(systemFacts("rail", { lines: 2, stations: 19 })).toBe("2 lines · 19 stations");
    expect(systemFacts("sacrt", { lines: 2, stations: 55 })).toBe("2 lines · 55 stations");
    expect(systemFacts("caltrain", { lines: 1, stations: 30 })).toBe("30 stations · saved trips, fares, live times");
  });
  it("counts one of a thing as one", () => {
    expect(systemFacts("ferry", { lines: 1, stations: 1 })).toBe("1 route · 1 terminal");
  });
  it("knows a system from anything else", () => {
    expect(["bart", "caltrain"].every(isSystem)).toBe(true);
    expect(["sfmta", "caltrain ", "", null, {}].some(isSystem)).toBe(false);
  });
  it("names the region and the device's key", () => {
    expect({ name: BAY.name, next: comeNext(COMING) }).toEqual({ name: "Bay Area", next: "Los Angeles and San Diego come next." });
    expect(SYSTEM_KEY).toBe("caltrip.system");
  });
});
// A FIXTURE: no such region. Two systems and no main railway, which the site must be able to show.
const MADE_UP = { prefix: "/xx", main: null, systems: ["vta", "muni"] as const satisfies readonly string[] };
describe("a region with no main railway", () => {
  const region = { ...MADE_UP, systems: [...MADE_UP.systems] };
  it("has its first system's page as its home, and the next one's under it", () => {
    expect(homeSystem(region)).toBe("vta");
    expect(systemHref(region, "vta", "vta")).toBe("/xx/");
    expect(systemHref(region, "vta", "muni")).toBe("/xx/");
    expect(systemHref(region, "vta", null)).toBe("/xx/");
    expect(systemHref(region, "muni", "vta")).toBe("/xx/systems/muni/");
  });
});
describe("a list in words", () => {
  it("joins one, two or more, and says what comes next of each", () => {
    expect([[], ["A"], ["A", "B"], ["A", "B", "C"]].map(listWords)).toEqual(["", "A", "A and B", "A, B and C"]);
    expect([[], ["A"], ["A", "B"]].map(comeNext)).toEqual(["", "A comes next.", "A and B come next."]);
  });
});
describe("a system in a sentence", () => {
  it("keeps a name's capitals and lowers a common noun's", () => {
    expect([systemInWords("bart"), systemInWords("ferry"), systemInWords("rail")]).toEqual(["BART", "ferries", "regional rail"]);
  });
  it("labels its list of lines, the ferries' routes", () => {
    expect([systemLinesLabel("bart"), systemLinesLabel("ferry")]).toEqual(["BART lines", "Ferry routes"]);
  });
});
