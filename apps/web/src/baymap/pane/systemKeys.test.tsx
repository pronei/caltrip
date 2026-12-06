// @vitest-environment jsdom
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { describe, expect, it } from "vitest";
import { legendFor } from "./systemKeys";

const base = { solo: false, interchangeNames: [] as string[] };
const row = (o: Partial<NetworkSystemStatus>): NetworkSystemStatus => ({ system: "bart", feed: "bart", positions: "estimated", asOf: "2026-12-01T17:57:00-08:00", stale: false, vehicles: 38, ...o });

describe("each system's key", () => {
  it("BART's key shows the one mark it can ever have", () => {
    expect(legendFor("bart", base).marks.map((m) => m.label)).toEqual(["Estimated: BART publishes stop times, not positions"]);
  });
  it("Caltrain's key holds the services and the station marks", () => {
    const l = legendFor("caltrain", base);
    expect(l.services).toBeTruthy();
    expect(l.stops!.map((s) => s.label)).toEqual(["Stop", "Express stop", "Change here", "Change here, to several"]);
  });
  it("the change line comes from the data", () => {
    expect(legendFor("vta", { ...base, interchangeNames: ["Mountain View", "Tamien", "San Jose Diridon"] }).stops!.at(-1)!.label)
      .toBe("Change for Caltrain at Mountain View, Tamien and San Jose Diridon");
  });
  it("each system's marks are the ones it can ever show", () => {
    const marks = (id: Parameters<typeof legendFor>[0]) => legendFor(id, base).marks.map((m) => m.label);
    expect(marks("caltrain")).toEqual(["Reported", "Getting old", "Estimated", "From the timetable"]);
    expect(marks("vta")).toEqual(["Reported", "Getting old"]);
    expect(marks("muni")).toEqual(["Reported", "Getting old"]);
    expect(marks("ferry")).toEqual(["Reported", "Getting old", "From the timetable"]);
    expect(marks("rail")).toEqual(["Reported", "From the timetable"]);
  });
  it("names its stops in its own words, with no change line where it meets no Caltrain station", () => {
    expect(legendFor("bart", { ...base, interchangeNames: ["Millbrae"] }).stops!.map((s) => s.label)).toEqual(["BART station", "Change for Caltrain at Millbrae"]);
    expect(legendFor("rail", { ...base, interchangeNames: ["Santa Clara", "San Jose Diridon"] }).stops!.at(-1)!.label).toBe("Change for Caltrain at Santa Clara and San Jose Diridon");
    const muni = legendFor("muni", base);
    expect(muni.stopsHead).toBe("Stops");
    expect(muni.stops!.map((s) => s.label)).toEqual(["Muni Metro stop"]);
    const ferry = legendFor("ferry", base);
    expect([ferry.linesHead, ferry.marksHead]).toEqual(["Routes", "Boats"]);
    expect(ferry.stops!.map((s) => s.label)).toEqual(["Ferry terminal"]);
  });
  it("lists its lines, and says they take their own colours while it is the only system on", () => {
    const l = legendFor("bart", { ...base, lines: [{ name: "Yellow", color: "#ffff33" }, { name: "Blue", color: "#0099cc" }] });
    expect(l.lines!.map((x) => x.name)).toEqual(["Yellow", "Blue"]);
    expect(l.linesNote).toBe("Each in its own colour while BART is the only system on.");
    expect(legendFor("caltrain", base).linesNote).toBeUndefined();
  });
  it("its last line is how often the service asks, in the service's own figure", () => {
    expect(legendFor("bart", { ...base, status: row({ everySeconds: 30 }) }).how).toBe("BART's stop times, about every 30 seconds");
    expect(legendFor("bart", { ...base, status: row({}), replay: true }).how).toBe("A replayed 511 recording, on its clock");
    expect(legendFor("vta", base).how).toBe("Positions from 511");
  });
  it("says when an on system has no live data, and never for Caltrain or a system that is off", () => {
    const silent = row({ system: "muni", feed: "511", positions: "none", asOf: null, stale: true, vehicles: 0 });
    expect(legendFor("muni", { ...base, status: silent }).noLive).toBe("No live data right now: its lines and stations show, and no trains.");
    expect(legendFor("muni", { ...base, status: silent, on: false }).noLive).toBeUndefined();
    expect(legendFor("muni", { ...base, status: row({ system: "muni", feed: "511", positions: "reported", vehicles: 29 }) }).noLive).toBeUndefined();
    expect(legendFor("caltrain", base).noLive).toBeUndefined();
  });
});
