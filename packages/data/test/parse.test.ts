import { describe, expect, it } from "vitest";
import { gtfsTime, parseCsv, parseGtfs, simplify, slug, stationName } from "../src/gtfs/parse.ts";
import { caltrainFeed } from "./fixtures/caltrain-feed.ts";

describe("parseCsv", () => {
  it("handles a BOM, quotes, escaped quotes, commas in fields and CRLF", () => {
    const rows = parseCsv('﻿a,b,c\r\n1,"x, y","say ""hi"""\r\n2,,\r\n');
    expect(rows).toEqual([
      { a: "1", b: "x, y", c: 'say "hi"' },
      { a: "2", b: "", c: "" },
    ]);
  });
});

describe("names and times", () => {
  it("cleans GTFS station names into names and slugs", () => {
    expect(stationName("San Jose Diridon")).toBe("San Jose Diridon");
    expect(stationName("Tamien Caltrain Station")).toBe("Tamien");
    expect(slug("22nd Street")).toBe("22nd-street");
    expect(gtfsTime("5:43:00")).toBe("05:43");
    expect(gtfsTime("24:02:00")).toBe("24:02");
  });
});

describe("simplify", () => {
  it("drops points within tolerance and keeps the ends", () => {
    const pts: [number, number][] = [[-122, 37], [-121.99995, 37.0000001], [-121.9999, 37], [-121.9999, 37.001]];
    expect(simplify(pts, 2)).toEqual([[-122, 37], [-121.9999, 37], [-121.9999, 37.001]]);
  });
});

describe("parseGtfs", () => {
  const data = parseGtfs(caltrainFeed, { operator: "CT" });

  it("orders stations along the line and takes zones from platforms", () => {
    expect(data.stations.map((s) => [s.id, s.zone, s.express])).toEqual([
      ["north", 1, true],
      ["south", 2, true],
    ]);
    expect(data.stations[1]).toMatchObject({ gtfsId: "south", platforms: { nb: "2n", sb: "2s" }, elevators: [{ id: "E1", name: "South Northbound" }] });
  });

  it("writes trains with numbers, services and arrives only when it differs", () => {
    const [express, local] = data.trains;
    expect(express).toMatchObject({ number: 501, service: "express", direction: "sb", tripId: "501", shapeId: "s1" });
    expect(express!.stops).toEqual([
      { stationId: "north", departs: "06:00" },
      { stationId: "south", departs: "06:21", arrives: "06:20" },
    ]);
    expect(local).toMatchObject({ number: 102, tripId: "M102", direction: "nb" });
    expect(local!.stops[0]!.departs).toBe("24:10");
  });

  it("keeps calendars, fares and colours", () => {
    expect(data.calendars.wk).toMatchObject({ days: [true, true, true, true, true, false, false], removed: ["20261126"] });
    expect(data.fares).toEqual({ "1-1": 4, "1-2": 6.25, "2-1": 6.25, "2-2": 4 });
    expect(data.routes[0]).toMatchObject({ id: "Express", color: "#ce202f", textColor: "#ffffff" });
    expect(data.shapes.s1).toHaveLength(2);
  });

  it("refuses a feed without stop times", () => {
    expect(() => parseGtfs({ ...caltrainFeed, "stop_times.txt": undefined }, { operator: "CT" })).toThrow(/stop_times/);
  });
});
