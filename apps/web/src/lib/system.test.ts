import { describe, expect, it } from "vitest";
import { isSystem, REGION, SYSTEM_KEY, systemFacts, systemHref, systemInWords, systemLinesLabel } from "./system";

describe("a system's address and facts", () => {
  it("Caltrain's page is the root; from another system's page the link says so", () => {
    expect(systemHref("caltrain", "caltrain")).toBe("/");
    expect(systemHref("caltrain", "bart")).toBe("/?system=caltrain");
    expect(systemHref("bart", "caltrain")).toBe("/systems/bart/");
    expect(systemHref("ferry", "bart")).toBe("/systems/ferry/");
  });
  it("words each system's facts in its own nouns", () => {
    expect(systemFacts("bart", { lines: 6, stations: 50 })).toBe("6 lines · 50 stations");
    expect(systemFacts("muni", { lines: 6, stations: 124 })).toBe("6 lines · 124 stops");
    expect(systemFacts("ferry", { lines: 12, stations: 15 })).toBe("12 routes · 15 terminals");
    expect(systemFacts("rail", { lines: 2, stations: 19 })).toBe("2 lines · 19 stations");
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
    expect(REGION).toEqual({ name: "Bay Area", next: "Los Angeles and San Diego come next." });
    expect(SYSTEM_KEY).toBe("caltrip.system");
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
