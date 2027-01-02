/** The single-agency reader, on two synthetic feeds and small changes to them. */
import { describe, expect, it } from "vitest";
import { alongM, lengthM } from "../src/core/geo.ts";
import { readSystem, type ReadOptions } from "../src/core/read.ts";
import type { LngLat, SystemFeed } from "../src/core/types.ts";
import type { GtfsFiles } from "../src/gtfs/tables.ts";
import { commuterEntry, commuterFeed, commuterSource } from "./fixtures/synthetic-commuter.ts";
import { lightRailEntry, lightRailFare, lightRailFeed, lightRailSource } from "./fixtures/synthetic-lightrail.ts";

const commuter = (change: GtfsFiles = {}, source: Partial<typeof commuterSource> = {}, opts?: ReadOptions) =>
  readSystem({ ...commuterFeed, ...change }, commuterEntry, { ...commuterSource, ...source }, opts);
const lightRail = (change: GtfsFiles = {}, source: Partial<typeof lightRailSource> = {}, opts?: ReadOptions) =>
  readSystem({ ...lightRailFeed, ...change }, lightRailEntry, { ...lightRailSource, ...source }, opts);
const trip = (feed: SystemFeed, id: string) => feed.trips.find((t) => t.id === id)!;
/** A file with one piece of text changed; the text must be there. */
const edit = (files: GtfsFiles, name: string, from: string, to: string): GtfsFiles => {
  expect(files[name]).toContain(from);
  return { [name]: files[name]!.replaceAll(from, to) };
};
const reversed = (text: string) => {
  const [header, ...body] = text.trim().split("\n");
  return [header, ...body.reverse()].join("\n");
};

describe("a commuter line", () => {
  const feed = commuter();
  const line = feed.system.lines[0]!;

  it("reads one line, its stations and its numbered trains", () => {
    expect(feed.system.lines).toHaveLength(1);
    expect(feed.system.stops.map((s) => s.platforms?.length)).toEqual([2, 2, 2, 2]);
    expect(feed.trips.every((t) => t.label && /^\d+$/.test(t.label))).toBe(true);
    expect(feed.trips.map((t) => t.id)).toEqual(["t101", "t103", "t102", "t104"]);
    expect(feed.system.patterns).toEqual([{ id: "main", name: "Prairie Line" }]);
    expect(feed.notes).toEqual([]);
    expect(feed.lineNotes).toEqual([]);
  });

  it("prices by zone, with the platforms' zone and not the station row's", () => {
    expect(feed.system.fares.kind).toBe("zones");
    expect(new Set(feed.system.stops.map((s) => s.fareZone)).size).toBe(3);
    expect(feed.system.stops.map((s) => s.fareZone)).toEqual(["A", "B", "B", "C"]);
  });

  it("keeps what the feed says of a station", () => {
    expect(feed.system.stops[1]).toEqual({
      id: "prairie:birch", name: "Birch", lon: -100, lat: 40.2, fareZone: "B", stopIds: ["birch", "birch-1", "birch-2"], parentId: "birch",
      platforms: [{ id: "birch-1", name: "Birch Platform 1", fareZone: "B" }, { id: "birch-2", name: "Birch Platform 2", fareZone: "B" }],
    });
  });

  it("places the stations along the line", () => {
    const along = line.stops.map((s) => s.alongM);
    expect(along).toEqual([...along].sort((a, b) => a - b));
    expect(Math.max(...along)).toBeLessThanOrEqual(line.lengthM);
    expect(line.stops.map((s) => s.stop)).toEqual(["prairie:alder", "prairie:birch", "prairie:cedar", "prairie:dogwood"]);
    expect(along[0]).toBe(0);
    expect(along[3]).toBe(line.lengthM);
  });

  it("describes the line, simplified to 15 m, and the shapes to 4 m", () => {
    expect(line).toMatchObject({
      id: "prairie:prairie-line", name: "Prairie Line", color: "#1a2b3c", routeIds: ["main"],
      routes: [{ id: "main", color: "#1a2b3c", textColor: "#ffffff" }],
      shape: [[-100, 40.3], [-100, 40.1], [-100.1, 40]],
    });
    expect(feed.shapes.down).toHaveLength(4);
    expect(readSystem(commuterFeed, commuterEntry, commuterSource, { shapeTolerance: 15 }).shapes.down).toHaveLength(3);
  });

  it("names a direction by where its longest trip ends when there are no headsigns", () => {
    expect(line.directions).toEqual(["Dogwood", "Alder"]);
  });

  it("reads times past midnight, and an arrival only where it differs", () => {
    expect(trip(feed, "t101")).toEqual({
      id: "t101", line: line.id, direction: 0, label: "101", pattern: "main", routeId: "main", shapeId: "down", calendar: "weekday",
      stops: [
        { stop: "prairie:alder", departs: "06:00" },
        { stop: "prairie:birch", departs: "06:12", arrives: "06:10" },
        { stop: "prairie:cedar", departs: "06:20" },
        { stop: "prairie:dogwood", departs: "06:35" },
      ],
    });
    expect(trip(feed, "t103").stops.at(-1)!.departs).toBe("24:13");
  });

  it("reads the feed's details and calendars", () => {
    expect(feed.agency).toBe("Prairie Rail District");
    expect(feed.system).toMatchObject({ id: "prairie", name: "Prairie Line", mode: "rail", timezone: "America/Chicago" });
    expect(feed.feed).toEqual({ version: "synthetic-1", start: "20260101", end: "20261231", publisher: "Prairie Rail District" });
    expect(feed.calendars).toEqual({
      weekday: { days: [true, true, true, true, true, false, false], start: "20260101", end: "20261231", added: [], removed: ["20260525", "20261126"], description: "Weekday" },
    });
  });
});

describe("a light-rail network", () => {
  const feed = lightRail();

  it("reads two lines that share stops", () => {
    expect(feed.system.lines.map((l) => l.directions)).toEqual([["Downtown", "Harbor"], ["Downtown", "Harbor"]]);
    expect(feed.system.lines.map((l) => [l.id, l.color, l.routes[0]!.color])).toEqual([["tramway:red", "#cc0000", "#cc0000"], ["tramway:blue", "", "#000000"]]);
    expect(feed.system.patterns).toHaveLength(2);
    const [red, blue] = feed.system.lines.map((l) => l.stops.map((s) => s.stop));
    expect(red).toEqual(["tramway:west-pier", "tramway:mill-street-r2", "tramway:junction", "tramway:market", "tramway:city-hall"]);
    expect(red!.filter((s) => blue!.includes(s))).toHaveLength(3);
  });

  it("reads stops without stations, and tells two named alike apart", () => {
    expect(feed.system.stops.every((s) => !s.platforms && !s.parentId)).toBe(true);
    expect(feed.system.stops).toHaveLength(7);
    expect(new Set(feed.system.stops.map((s) => s.id)).size).toBe(feed.system.stops.length);
    expect(feed.system.stops.filter((s) => s.name === "Mill Street").map((s) => s.id)).toEqual(["tramway:mill-street-b2", "tramway:mill-street-r2"]);
  });

  it("reads a flat fare, dates with no weekly calendar, and trips with no label", () => {
    expect(feed.trips.every((t) => t.label === undefined)).toBe(true);
    expect(feed.system.fares).toEqual({ kind: "flat", adult: lightRailFare });
    expect(Object.values(feed.calendars).every((c) => c.days.every((d) => !d) && c.start === "" && c.added.length > 0)).toBe(true);
    expect(feed.feed).toEqual({ version: "", start: "", end: "", publisher: "" });
  });

  it("drops a call at a stop the feed doesn't have, and says so", () => {
    expect(feed.notes).toEqual([expect.stringMatching(/^trip .+: unknown stop /)]);
    expect(feed.notes).toEqual(["trip r-in: unknown stop ghost"]);
    expect(feed.lineNotes).toEqual([]);
    expect(trip(feed, "r-in").stops).toHaveLength(5);
  });
});

describe("any feed", () => {
  it("groups every route into one line when asked", () => {
    const { system, trips } = lightRail({}, { groupBy: "system" });
    expect(system.lines).toHaveLength(1);
    expect(system.lines[0]).toMatchObject({ id: "tramway", name: "Harbor Tramway", color: "", routeIds: ["R", "B"] });
    expect(system.lines[0]!.routes).toHaveLength(2);
    expect(trips.every((t) => t.line === "tramway")).toBe(true);
    expect(system.patterns).toHaveLength(2);
  });

  it("gives a grouped line no colour, even with one route", () => {
    const { system } = commuter({}, { groupBy: "system" });
    expect(system.lines).toHaveLength(1);
    expect(system.lines[0]).toMatchObject({ id: "prairie", color: "", routes: [{ id: "main", color: "#1a2b3c" }] });
  });

  it("treats a missing direction_id as direction 0", () => {
    const feed = lightRail(edit(lightRailFeed, "trips.txt", "direction_id", "unused"));
    expect(feed.trips).toHaveLength(4);
    expect(feed.trips.every((t) => t.direction === 0)).toBe(true);
    // Each headsign is on one trip, so the first in code-unit order names direction 0.
    expect(feed.system.lines.map((l) => l.directions)).toEqual([["Downtown", ""], ["Downtown", ""]]);
    expect(feed.lineNotes).toContain("line tramway:red: trip r-out runs against the line's stop order");
  });

  it("leaves out routes the source doesn't pick", () => {
    const none = lightRail({}, { routeTypes: ["2"] });
    expect([none.system.lines, none.trips, none.system.stops, none.system.patterns]).toEqual([[], [], [], []]);
    expect(lightRail({}, { routeTypes: ["2"], groupBy: "system" }).system.lines).toEqual([]);
    expect(lightRail({}, { shortNames: ["Blue"] }).system.lines.map((l) => l.name)).toEqual(["Blue"]);
    expect(lightRail({}, { skip: /^blue/i }).system.lines.map((l) => l.name)).toEqual(["Red"]);
    expect(lightRail({}, { skip: /line/i }).system.lines).toHaveLength(2); // the long name counts only without a short one
    expect(commuter({}, { skip: /^prairie/i }).system.lines).toEqual([]);
    expect(lightRail({}, { shortNames: ["Blue"] }).system.stops.map((s) => s.id)).toContain("tramway:mill-street");
  });

  it("picks routes of every type when the source lists none", () => {
    const files = edit(lightRailFeed, "routes.txt", "B,HT,Blue,Blue Line,0", "B,HT,Blue,Blue Line,102");
    expect(lightRail(files).system.lines.map((l) => l.name)).toEqual(["Red"]);
    const { routeTypes: _, ...anyType } = lightRailSource;
    const all = readSystem({ ...lightRailFeed, ...files }, lightRailEntry, anyType);
    expect(all).toEqual(lightRail());
    expect(readSystem({ ...lightRailFeed, ...files }, lightRailEntry, { ...anyType, skip: /^red/i }).system.lines.map((l) => l.name)).toEqual(["Blue"]);
  });

  it("names lines by the long name when asked", () => {
    const { system } = lightRail({}, { name: "long" });
    expect(system.lines.map((l) => [l.id, l.name])).toEqual([["tramway:red-line", "Red Line"], ["tramway:blue-line", "Blue Line"]]);
    expect(system.patterns[0]).toEqual({ id: "R", name: "Red Line" });
  });

  it.each([["commuter", commuter, commuterFeed], ["light rail", lightRail, lightRailFeed]] as const)("is the same whatever order the feed's rows come in: %s", (_, read, files) => {
    const shuffled = read(Object.fromEntries(["stops.txt", "stop_times.txt", "trips.txt", "shapes.txt", "calendar_dates.txt"].map((f) => [f, reversed(files[f]!)])));
    const before = read();
    const byId = (feed: SystemFeed) => Object.fromEntries(feed.trips.map((t) => [t.id, t]));
    expect(shuffled.system).toEqual(before.system);
    expect(byId(shuffled)).toEqual(byId(before));
    expect(shuffled.calendars).toEqual(before.calendars);
    expect(shuffled.shapes).toEqual(before.shapes);
  });

  it("refuses a feed without stop times", () => {
    expect(() => lightRail({ "stop_times.txt": undefined })).toThrow(/stop_times/);
  });

  it("drops a trip left with fewer than two stops, and the stops only it served", () => {
    const feed = commuter({ "stop_times.txt": "trip_id,stop_id,arrival_time,departure_time,stop_sequence\nt101,alder-1,6:00:00,6:00:00,1\nt101,nowhere,6:10:00,6:10:00,2\nt102,dogwood-2,7:00:00,7:00:00,1\nt102,cedar-2,7:15:00,7:15:00,2" });
    expect(feed.trips.map((t) => t.id)).toEqual(["t102"]);
    expect(feed.system.stops.map((s) => s.name)).toEqual(["Cedar", "Dogwood"]);
    expect(feed.notes).toEqual(["trip t101: unknown stop nowhere", "trip t101: fewer than two stops", "trip t103: fewer than two stops", "trip t104: fewer than two stops"]);
  });

  it("notes a trip of a route the feed doesn't have, in the order of the trips", () => {
    const rows = commuterFeed["trips.txt"]!.split("\n");
    const feed = commuter({
      "trips.txt": [rows[0], "gone,weekday,t201,0,down,201", ...rows.slice(1), "main,weekday,t203,0,down,203"].join("\n"),
      "stop_times.txt": `${commuterFeed["stop_times.txt"]}\nt201,alder-1,9:00:00,9:00:00,1\nt201,birch-1,9:10:00,9:10:00,2`,
    });
    expect(feed.notes).toEqual(["trip t201: unknown route gone", "trip t203: fewer than two stops"]);
    expect(feed.trips.map((t) => t.id)).toEqual(["t101", "t103", "t102", "t104"]);
  });

  it("says nothing of the trips of a route the source doesn't pick", () => {
    for (const source of [{ routeTypes: ["2"] }, { shortNames: ["Blue"] }, { skip: /^red/i }]) {
      const feed = lightRail({}, source); // without Red, the call at "ghost" goes unread too
      expect(feed.trips.some((t) => t.routeId === "R")).toBe(false);
      expect(feed.notes).toEqual([]);
    }
  });

  it("keeps a station no trip serves only when asked, and on no line", () => {
    const [without, kept] = [commuter(), commuter({}, {}, { keepUnserved: true })];
    expect(without.system.stops.map((s) => s.name)).not.toContain("Elder");
    expect(kept.system.stops).toEqual([...without.system.stops, {
      id: "prairie:elder", name: "Elder", lon: -100, lat: 40.15, fareZone: "B", stopIds: ["elder", "elder-1", "elder-2"], parentId: "elder",
      platforms: [{ id: "elder-1", name: "Elder Platform 1", fareZone: "B" }, { id: "elder-2", name: "Elder Platform 2", fareZone: "B" }],
    }]);
    for (const feed of [without, kept]) expect(feed.system.lines[0]!.stops.map((s) => s.stop)).not.toContain("prairie:elder");
    expect({ ...kept, system: { ...kept.system, stops: [] } }).toEqual({ ...without, system: { ...without.system, stops: [] } });
  });

  it("leaves out a stop only other routes serve, even when keeping the unserved", () => {
    const stops = `${lightRailFeed["stops.txt"]}\nx1,Depot,40.05,-100`;
    const blue = lightRail({ "stops.txt": stops }, { shortNames: ["Blue"] }, { keepUnserved: true });
    expect(blue.system.stops.map((s) => s.name).sort()).toEqual(["City Hall", "Depot", "East Pier", "Junction", "Market", "Mill Street"]);
  });

  it("keeps, when asked, a stop only its own dropped trips call at", () => {
    const change = {
      "trips.txt": `${commuterFeed["trips.txt"]}\nmain,weekday,t999,0,down,999`,
      "stop_times.txt": `${commuterFeed["stop_times.txt"]}\nt999,elder-1,9:00:00,9:00:00,1`,
    };
    expect(commuter(change).system.stops.map((s) => s.name)).not.toContain("Elder");
    const kept = commuter(change, {}, { keepUnserved: true });
    expect(kept.system.stops.map((s) => s.name)).toContain("Elder");
    expect(kept.notes).toEqual(["trip t999: fewer than two stops"]);
  });

  it("leaves out an unserved platform whose station is missing, silently", () => {
    const stops = commuterFeed["stops.txt"]!.split("\n").filter((r) => !r.startsWith("elder,")).join("\n");
    for (const keepUnserved of [false, true]) {
      const feed = commuter({ "stops.txt": stops }, {}, { keepUnserved });
      expect(feed.system.stops.map((s) => s.name)).toEqual(["Alder", "Birch", "Cedar", "Dogwood"]);
      expect(feed.notes).toEqual([]);
    }
  });

  it("draws a line by its longest shape, whatever the shapes' ids", () => {
    const feed = commuter({
      "trips.txt": `${edit(commuterFeed, "trips.txt", "t101,0,down", "t101,0,a-short")["trips.txt"]}\nmain,weekday,t105,0,z-short,105`,
      "stop_times.txt": `${commuterFeed["stop_times.txt"]}\nt105,alder-1,9:00:00,9:00:00,1\nt105,birch-1,9:10:00,9:10:00,2`,
      "shapes.txt": `${commuterFeed["shapes.txt"]}\na-short,-100,40.3,1\na-short,-100,40.2,2\nz-short,-100,40.3,1\nz-short,-100,40.2,2`,
    });
    expect(feed.system.lines[0]!.shape).toEqual([[-100, 40.3], [-100, 40.1], [-100.1, 40]]);
  });

  it("names a direction by its most common headsign, not the first", () => {
    const calls = lightRailFeed["stop_times.txt"]!.split("\n").filter((row) => row.startsWith("r-in,"));
    const again = (trip: string) => calls.map((row) => row.replace("r-in,", `${trip},`));
    const feed = lightRail({
      "trips.txt": `${lightRailFeed["trips.txt"]}\nR,d1,r-in-2,0,red-in,Downtown\nR,d1,r-in-3,0,red-in,Airport`,
      "stop_times.txt": [lightRailFeed["stop_times.txt"], ...again("r-in-2"), ...again("r-in-3")].join("\n"),
    });
    expect(feed.trips).toHaveLength(6);
    expect(feed.system.lines[0]!.directions).toEqual(["Downtown", "Harbor"]);
  });

  it("goes by the longest trip, not the first, where there is no shape or headsign", () => {
    const { system } = commuter({
      "shapes.txt": undefined,
      "trips.txt": `${commuterFeed["trips.txt"]}\nmain,weekday,t100,0,,100`,
      "stop_times.txt": `${commuterFeed["stop_times.txt"]}\nt100,alder-1,5:00:00,5:00:00,1\nt100,birch-1,5:10:00,5:10:00,2`,
    });
    expect(system.lines[0]!.directions).toEqual(["Dogwood", "Alder"]);
    expect(system.lines[0]!.shape).toEqual([[-100, 40.3], [-100, 40.2], [-100, 40.1], [-100.1, 40]]);
  });

  it("gives a station no zone when its platforms are in two", () => {
    const birch = commuter(edit(commuterFeed, "stops.txt", "birch-2,Birch Platform 2,40.2,-100.0000004,B", "birch-2,Birch Platform 2,40.2,-100.0000004,C")).system.stops[1]!;
    expect(birch.name).toBe("Birch");
    expect(birch).not.toHaveProperty("fareZone");
    expect(birch.platforms!.map((p) => p.fareZone)).toEqual(["B", "C"]);
  });

  it("gives a stop with no platforms its own zone", () => {
    const stops = lightRailFeed["stops.txt"]!.split("\n").map((row, i) => `${row},${i ? "T" : "zone_id"}`).join("\n");
    expect(lightRail({ "stops.txt": stops }).system.stops.map((s) => s.fareZone)).toEqual(Array(7).fill("T"));
  });

  it("never makes up a time: a call with none is dropped and noted", () => {
    const feed = commuter(edit(commuterFeed, "stop_times.txt", "birch-1,6:10:00,6:12:00", "birch-1,,"));
    expect(trip(feed, "t101").stops.map((s) => s.stop)).toEqual(["prairie:alder", "prairie:cedar", "prairie:dogwood"]);
    expect(feed.notes).toEqual(["trip t101: no time at stop birch-1"]);
  });

  it("draws a line with no shape from stop to stop", () => {
    const line = commuter({ "shapes.txt": undefined }).system.lines[0]!;
    expect(line.shape).toEqual([[-100, 40.3], [-100, 40.2], [-100, 40.1], [-100.1, 40]]);
    expect(line.stops.map((s) => s.stop.split(":")[1])).toEqual(["alder", "birch", "cedar", "dogwood"]);
  });

  it("notes trips that run past the end of the line's shape, where the rule can't order the stops", () => {
    const { system, trips, notes, lineNotes } = commuter({
      ...edit(commuterFeed, "stops.txt", "Alder", "Zinnia"),
      "shapes.txt": "shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence\ndown,-100,40.1,1\ndown,-100.1,40,2",
    });
    expect(system.lines[0]!.stops.map((s) => s.alongM).slice(0, 3)).toEqual([0, 0, 0]);
    expect(trips).toHaveLength(4);
    expect(notes).toEqual([]);
    expect(lineNotes).toEqual(["t101", "t103", "t102", "t104"].map((t) => `line prairie:prairie-line: trip ${t} runs against the line's stop order`));
  });

  it("follows direction 1 when a line has no trips the other way", () => {
    const feed = commuter({ "trips.txt": commuterFeed["trips.txt"]!.split("\n").filter((r) => !r.includes(",0,down,")).join("\n") });
    const line = feed.system.lines[0]!;
    expect(line.shape[0]).toEqual([-100.1, 40]);
    expect(line.stops.map((s) => s.stop.split(":")[1])).toEqual(["dogwood", "cedar", "birch", "alder"]);
    expect(line.directions).toEqual(["", "Alder"]);
    expect(feed.notes).toEqual([]);
    expect(feed.lineNotes).toEqual([]);
  });

  it("makes no line of a route no kept trip runs on, and keeps its pattern", () => {
    // Green has no trips at all; Gold's only trip is dropped, for it has one call.
    const change = {
      "routes.txt": `${lightRailFeed["routes.txt"]}G,HT,Green,,0,,\nY,HT,Gold,,0,,\n`,
      "trips.txt": `${lightRailFeed["trips.txt"]}\nY,d1,y-in,0,,Downtown`,
      "stop_times.txt": `${lightRailFeed["stop_times.txt"]}\ny-in,10:00:00,10:00:00,s1,1`,
    };
    const { system, notes } = lightRail(change);
    expect(system.lines.map((l) => l.id)).toEqual(["tramway:red", "tramway:blue"]);
    expect(system.patterns.map((p) => p.id)).toEqual(["R", "B", "G", "Y"]);
    expect(notes).toContain("trip y-in: fewer than two stops");
  });

  it("keeps a route with no trips in the one line of a grouped system", () => {
    const routes = `${lightRailFeed["routes.txt"]}G,HT,Green,,0,,\n`;
    const { system } = lightRail({ "routes.txt": routes }, { groupBy: "system" });
    expect(system.lines).toHaveLength(1);
    expect(system.lines[0]!.routeIds).toEqual(["R", "B", "G"]);
    expect(system.lines[0]!.routes.map((r) => r.id)).toEqual(["R", "B", "G"]);
    expect(system.patterns.map((p) => p.id)).toEqual(["R", "B", "G"]);
  });

  it("keeps the one line of a grouped system whose every trip is gone, with its routes and nothing else", () => {
    const { system, trips } = lightRail({ "trips.txt": lightRailFeed["trips.txt"]!.split("\n")[0] }, { groupBy: "system" });
    expect(trips).toEqual([]);
    expect(system.stops).toEqual([]);
    expect(system.lines).toHaveLength(1);
    expect(system.lines[0]).toMatchObject({ id: "tramway", directions: ["", ""], shape: [], lengthM: 0, stops: [], routeIds: ["R", "B"] });
    expect(system.lines[0]!.routes.map((r) => r.id)).toEqual(["R", "B"]);
    expect(system.patterns.map((p) => p.id)).toEqual(["R", "B"]);
  });

  it("tells two lines named alike apart", () => {
    expect(lightRail(edit(lightRailFeed, "routes.txt", "Blue,", "Red,")).system.lines.map((l) => l.id)).toEqual(["tramway:red-r", "tramway:red-b"]);
  });

  it("gives every stop its own id even when the suffixed names collide", () => {
    const stops = lightRailFeed["stops.txt"]!.replace("West Pier", "Mill Street R2").replace("East Pier", "車站");
    const ids = lightRail({ "stops.txt": stops }).system.stops.map((s) => s.id);
    expect(new Set(ids).size).toBe(7);
    expect(ids).toEqual(expect.arrayContaining(["tramway:mill-street-r2", "tramway:mill-street-r2-2", "tramway:b1"]));
  });

  it("reads a platform whose station is missing as a stop of its own, and says so", () => {
    const stops = commuterFeed["stops.txt"]!.split("\n").filter((r) => !r.startsWith("birch,")).join("\n");
    const feed = commuter({ "stops.txt": stops });
    expect(feed.system.stops.map((s) => s.id)).toContain("prairie:birch-platform-1");
    expect(feed.notes).toEqual(["stop birch-1: unknown parent station birch", "stop birch-2: unknown parent station birch"]);
  });
});

describe("distances along a line", () => {
  const line: LngLat[] = [[-100, 40], [-100, 41]];
  it("measures a straight line", () => {
    expect(Math.abs(lengthM(line) - 111_195)).toBeLessThanOrEqual(1); // one degree of a circle of 6,371,008.8 m
  });
  it("puts the midpoint halfway", () => {
    expect(Math.abs(alongM(line, [-100, 40.5]) - lengthM(line) / 2)).toBeLessThanOrEqual(1);
  });
  it("clamps a point beyond the end", () => {
    expect(alongM(line, [-100, 42])).toBe(lengthM(line));
    expect(alongM(line, [-100, 39])).toBe(0);
  });
});

describe("stops grouped into stations by name", () => {
  // Harbor Tramway again, its stops renamed: each test says what the two Mill Street stops are called and how far apart they are.
  const byName = { byName: { ending: /\s*\((east|west)\)$/i, withinM: 250 } };
  const mill = (r2: string, b2: string, source: Partial<typeof lightRailSource> = byName) => {
    const stops = lightRailFeed["stops.txt"]!.replace("r2,Mill Street,40.01,-100.015", `r2,${r2}`).replace("b2,Mill Street,40.01,-99.985", `b2,${b2}`);
    return lightRail({ "stops.txt": stops }, source).system.stops;
  };

  it("joins two whose names differ only by the ending, halfway between them", () => {
    const stops = mill("Mill Street (East),40.01,-100.001", "Mill Street (West),40.01,-99.999");
    expect(stops).toHaveLength(6);
    expect(stops.find((s) => s.name === "Mill Street")).toEqual({
      id: "tramway:mill-street", name: "Mill Street", lon: -100, lat: 40.01, stopIds: ["b2", "r2"],
      platforms: [{ id: "b2", name: "Mill Street (West)", lon: -99.999, lat: 40.01 }, { id: "r2", name: "Mill Street (East)", lon: -100.001, lat: 40.01 }],
    });
  });
  it("keeps two apart that are further than the source allows", () => {
    expect(mill("Mill Street (East),40.01,-100.002", "Mill Street (West),40.01,-99.998").filter((s) => s.name === "Mill Street").map((s) => s.stopIds)).toEqual([["b2"], ["r2"]]);
  });
  it("keeps two apart whose names differ by more than the ending", () => {
    expect(mill("Mill Street (East),40.01,-100", "Mill Street North (West),40.01,-100")).toHaveLength(7);
  });
  it("leaves every stop as it is for a source that doesn't ask", () => {
    const stops = mill("Mill Street (East),40.01,-100", "Mill Street (West),40.01,-100", {});
    expect(stops).toHaveLength(7);
    expect(stops.every((s) => !s.platforms)).toBe(true);
  });
  it("doesn't take in a stop that only another system's trips call at", () => {
    const feed = lightRail({
      "stops.txt": `${lightRailFeed["stops.txt"]}\nbus,Junction (East),40.02,-100`,
      "routes.txt": `${lightRailFeed["routes.txt"]}9,HT,9,Nine,3,,\n`,
      "trips.txt": `${lightRailFeed["trips.txt"]}\n9,d1,b9,0,,`,
      "stop_times.txt": `${lightRailFeed["stop_times.txt"]}\nb9,08:00:00,08:00:00,bus,1\nb9,08:10:00,08:10:00,s2,2`,
    }, byName);
    expect(feed.system.stops.find((s) => s.name === "Junction")!.stopIds).toEqual(["s1"]);
  });
});

it("marks a stop where no trip lets anyone board or leave, and not one where some trip does", () => {
  const [header, ...rows] = lightRailFeed["stop_times.txt"]!.trim().split("\n");
  const shut = (row: string) => (/,r2,/.test(row) || row.startsWith("r-in") && /,s1,/.test(row) ? `${row},1,1` : `${row},0,0`);
  const { stops } = lightRail({ "stop_times.txt": [`${header},pickup_type,drop_off_type`, ...rows.map(shut)].join("\n") }).system;
  expect(stops.filter((s) => s.noBoarding).map((s) => s.stopIds)).toEqual([["r2"]]);
});

describe("the other direction's track", () => {
  it("is read only for a source that asks", () => {
    expect(lightRail().back).toBeUndefined();
    expect(Object.keys(lightRail({}, { bothWays: true }).back!)).toEqual(["tramway:red", "tramway:blue"]);
  });
  it("changes nothing else of the read", () => {
    const { back: _, ...rest } = lightRail({}, { bothWays: true });
    expect(rest).toEqual(lightRail());
  });
  it("is left out of a line that runs one way only", () => {
    const oneWay = lightRail(edit(lightRailFeed, "trips.txt", "R,d1,r-out,1,", "R,d1,r-out,0,"), { bothWays: true });
    expect(Object.keys(oneWay.back!)).toEqual(["tramway:blue"]);
  });
});

it("calls a direction by where its longest trip ends, for a source whose headsigns aren't for riders", () => {
  expect(lightRail({}, { headsigns: false }).system.lines.map((l) => l.directions)).toEqual([["City Hall", "West Pier"], ["City Hall", "East Pier"]]);
});
