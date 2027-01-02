import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readSystem } from "../src/core/read.ts";
import { systemEntry } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
import { caltrainSchedule } from "../src/gtfs/caltrain-view.ts";
import { parseGtfs, type GtfsFiles } from "../src/gtfs/parse.ts";
import { caltrainFeed, caltrainFeedWithRiders } from "./fixtures/caltrain-feed.ts";
import { reachedFrom } from "./helpers/imports.ts";

const parse = (files: GtfsFiles) => parseGtfs(files, { operator: "CT" });
const read = (files: GtfsFiles) => readSystem(files, systemEntry("caltrain")!, sourceOf("caltrain")!, { keepUnserved: true });
/** The feed with rows added to the end of one file. */
const plus = (files: GtfsFiles, file: string, ...rows: string[]): GtfsFiles => ({ ...files, [file]: [files[file]!.trimEnd(), ...rows].join("\n") });

describe("Caltrain's view of the core", () => {
  it("is what parseGtfs returns", () => {
    expect(caltrainSchedule(read(caltrainFeed), caltrainFeed, { operator: "CT" })).toEqual(parse(caltrainFeed));
  });

  it("fails on anything the reader had to drop", () => {
    expect(() => parse(plus(caltrainFeed, "stop_times.txt", "501,6:30:00,6:30:00,nowhere,3"))).toThrow(/unknown stop nowhere/);
    expect(() => parse(plus(caltrainFeed, "stop_times.txt", "501,,,2s,3"))).toThrow(/no time at stop 2s/);
  });

  it("fails on a train at a stop that is part of no station", () => {
    const files = plus(plus(caltrainFeed, "stops.txt", "alone,Alone,37.05,-122.0,20,0,"), "stop_times.txt", "501,6:30:00,6:30:00,alone,3");
    expect(() => parse(files)).toThrow(/Trip 501 stops at unknown stop Alone/);
  });

  it("fails on a route it has no service for, whatever its type", () => {
    expect(() => parse(plus(caltrainFeed, "routes.txt", "Baby Bullet,CT,Baby Bullet,,2,,"))).toThrow(/^Unknown Caltrain route Baby Bullet$/);
    expect(() => parse(plus(caltrainFeed, "routes.txt", "Shuttle,CT,Shuttle,,3,,"))).toThrow(/^Unknown Caltrain route Shuttle$/);
  });

  it("reads a route it knows whatever type the feed gives it", () => {
    const routes = caltrainFeed["routes.txt"]!.replace("Express,CT,Express,,2,", "Express,CT,Express,,102,");
    expect(routes).not.toBe(caltrainFeed["routes.txt"]);
    expect(parse({ ...caltrainFeed, "routes.txt": routes })).toEqual(parse(caltrainFeed));
  });

  it("fails on a train whose route isn't in the feed, so a station only it calls at can't go missing", () => {
    let files = plus(caltrainFeed, "trips.txt", "Ghost,wk,G1,1,,901");
    files = plus(files, "stops.txt", "quiet,Quiet Caltrain Station,37.15,-122.05,10,1,", "3s,Quiet Caltrain Station Southbound,37.15,-122.05,20,0,quiet");
    files = plus(files, "stop_times.txt", "G1,7:00:00,7:00:00,1s,1", "G1,7:10:00,7:10:00,3s,2");
    expect(() => parse(files)).toThrow(/trip G1: unknown route Ghost/);
  });

  it("names the agency by the operator's code when the feed has no name for it", () => {
    const files = { ...caltrainFeed, "agency.txt": "agency_id,agency_timezone\nCT,America/Los_Angeles\n" };
    expect(parse(files).agency).toBe("CT");
    expect(parse(caltrainFeed).agency).toBe("Caltrain");
  });

  it("takes one fare from two zone ids with the same number, and fails when they disagree", () => {
    const twoIds = (price: string): GtfsFiles => ({
      ...plus(plus(caltrainFeed, "farezone_attributes.txt", "11,Zone 1-North again"), "fare_rules.txt", "f3,,11,11"),
      "fare_attributes.txt": `${caltrainFeed["fare_attributes.txt"]}f3,${price},USD,1,\n`,
    });
    expect(parse(twoIds("4.00")).fares).toEqual(parse(caltrainFeed).fares);
    expect(() => parse(twoIds("5.00"))).toThrow("Zones 1-1 have two fares, 4 and 5");
  });

  it("prices no pair of zones but those a rule names, even when their ids make the same key", () => {
    // The one rule is "A-B" to "C". "A" to "B-C" would be looked up by the same key, "A-B-C".
    const files = {
      ...caltrainFeed,
      "stops.txt": caltrainFeed["stops.txt"]!.replace(/,10,0,/g, ",A-B,0,").replace(/,20,0,/g, ",C,0,"),
      "farezone_attributes.txt": "zone_id,zone_name\nA-B,Zone 1\nC,Zone 2\nA,Zone 3\nB-C,Zone 4\n",
      "fare_rules.txt": "fare_id,route_id,origin_id,destination_id\nf2,,A-B,C\n",
    };
    expect(parse(files).fares).toEqual({ "1-2": 6.25 });
  });

  it("fails when a station's platforms are in two fare zones, or in none", () => {
    const stops = caltrainFeed["stops.txt"]!;
    const southbound = "2s,South Caltrain Station Southbound,37.1,-122.0,20";
    expect(stops).toContain(southbound);
    expect(() => parse({ ...caltrainFeed, "stops.txt": stops.replace(southbound, southbound.replace(/20$/, "10")) })).toThrow(/South has 2 fare zones across its platforms/);
    expect(() => parse({ ...caltrainFeed, "farezone_attributes.txt": "zone_id,zone_name\n10,Zone 1-North\n" })).toThrow(/South has 0 fare zones across its platforms/);
  });

  it("fails on zone fares the reader can't read, rather than price nothing", () => {
    const fares = caltrainFeed["fare_attributes.txt"]!.replace("6.25,USD", "6.25,CAD");
    expect(() => parse({ ...caltrainFeed, "fare_attributes.txt": fares })).toThrow(/fares can't be read/);
  });

  it("keeps a station no train serves, in its place along the line", () => {
    const data = parse(plus(caltrainFeed, "stops.txt",
      "quiet,Quiet Caltrain Station,37.15,-122.05,10,1,",
      "3n,Quiet Caltrain Station Northbound,37.15,-122.05,20,0,quiet",
      "3s,Quiet Caltrain Station Southbound,37.15,-122.05,20,0,quiet"));
    expect(data.stations.map((s) => s.id)).toEqual(["north", "quiet", "south"]);
    expect(data.stations[1]).toMatchObject({ gtfsId: "quiet", zone: 2, express: false, platforms: { nb: "3n", sb: "3s" } });
  });

  it("orders stations by the trains, not by a shape some trains run past the end of", () => {
    // The line's only shape runs from North to San Francisco: every station south of North lands on its first point.
    const files = {
      ...caltrainFeedWithRiders,
      "trips.txt": caltrainFeedWithRiders["trips.txt"]!.replace("M102,0,,M102", "M102,0,s1,M102"),
      "shapes.txt": "shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence\ns1,-122.1,37.2,1\ns1,-122.4,37.5,2\n",
    };
    expect(read(files).lineNotes).not.toEqual([]);
    expect(parse(files).stations).toEqual(parse(caltrainFeedWithRiders).stations);
  });

  it("goes by the feed's own order where nothing else decides", () => {
    // Two stations no train serves, at one latitude, and a second northbound platform: the later row wins, as ever.
    const quiet = (id: string, name: string) => [`${id},${name},37.15,-122.05,10,1,`, `${id}-n,${name} Northbound,37.15,-122.05,20,0,${id}`];
    const data = parse(plus(caltrainFeed, "stops.txt", ...quiet("z", "Zed"), ...quiet("a", "Ay"), "0n,South Caltrain Station Northbound,37.1,-122.0,20,0,south"));
    expect(data.stations.map((s) => s.id)).toEqual(["north", "zed", "ay", "south"]);
    expect(data.stations.at(-1)!.platforms.nb).toBe("0n");
  });
});

it.each(["index.ts", "network/index.ts"])("keeps the build-time files out of everything %s reaches", (entry) => {
  const reached = reachedFrom(new URL(`../src/${entry}`, import.meta.url), { lazy: true });
  // core/fares may reach an island. The walk does get that far, and into the network's types.
  expect(reached).toContain("core/registry.ts");
  if (entry === "index.ts") expect(reached).toContain("core/fares.ts");
  const buildTime = ["core/sources.ts", "core/read.ts", "core/read-fares.ts", "core/summary.ts", "gtfs/parse.ts", "gtfs/caltrain-view.ts", "gtfs/tables.ts"];
  for (const file of buildTime) expect(existsSync(new URL(`../src/${file}`, import.meta.url)), file).toBe(true);
  expect(reached.filter((file) => buildTime.includes(file))).toEqual([]);
});
