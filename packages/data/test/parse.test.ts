import { describe, expect, it } from "vitest";
import { gtfsTime, parseCsv, parseGtfs, simplify, slug, stationName } from "../src/gtfs/parse.ts";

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

/** A two-station, two-train feed in the shape 511 publishes for Caltrain. */
const feed = {
  "agency.txt": "agency_id,agency_name,agency_url,agency_timezone\nCT,Caltrain,https://example.org,America/Los_Angeles\n",
  "feed_info.txt": "feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version\n511 SF Bay,x,en,20260101,20261231,1\n",
  "farezone_attributes.txt": "zone_id,zone_name\n10,Zone 1-North\n20,Zone 2-South\n",
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,zone_id,location_type,parent_station",
    "south,South Caltrain Station,37.1,-122.0,10,1,",
    "north,North,37.2,-122.1,10,1,",
    "1n,North Caltrain Station Northbound,37.2,-122.1,10,0,north",
    "1s,North Caltrain Station Southbound,37.2,-122.1,10,0,north",
    "2n,South Caltrain Station Northbound,37.1,-122.0,20,0,south",
    "2s,South Caltrain Station Southbound,37.1,-122.0,20,0,south",
    "E1,Elevator: South Caltrain Station Northbound,37.1,-122.0,20,2,south",
  ].join("\n"),
  "routes.txt": "route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color\nExpress,CT,Express,,2,CE202F,FFFFFF\nLocal Weekday,CT,Local Weekday,,2,,\n",
  "trips.txt": "route_id,service_id,trip_id,direction_id,shape_id,trip_short_name\nExpress,wk,501,1,s1,501\nLocal Weekday,wk,M102,0,,M102\n",
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "501,6:00:00,6:00:00,1s,1",
    "501,6:20:00,6:21:00,2s,2",
    "M102,24:10:00,24:10:00,2n,1",
    "M102,24:40:00,24:40:00,1n,2",
  ].join("\n"),
  "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwk,1,1,1,1,1,0,0,20260101,20261231\n",
  "calendar_dates.txt": "service_id,date,exception_type\nwk,20261126,2\n",
  "shapes.txt": "shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence\ns1,-122.1,37.2,1\ns1,-122.05,37.15,2\ns1,-122.0,37.1,3\n",
  "fare_attributes.txt": "fare_id,price,currency_type,payment_method,transfers\nf1,4.00,USD,1,\nf2,6.25,USD,1,\n",
  "fare_rules.txt": "fare_id,route_id,origin_id,destination_id\nf1,,10,10\nf1,,20,20\nf2,,10,20\nf2,,20,10\n",
};

describe("parseGtfs", () => {
  const data = parseGtfs(feed, { operator: "CT" });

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
    expect(() => parseGtfs({ ...feed, "stop_times.txt": undefined }, { operator: "CT" })).toThrow(/stop_times/);
  });
});
