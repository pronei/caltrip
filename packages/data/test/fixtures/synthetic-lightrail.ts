// A synthetic light-rail network, for tests only: its stops, trips, dates and fare are invented and never reach a build.
import type { SystemEntry } from "../../src/core/registry.ts";
import type { SystemSource } from "../../src/core/sources.ts";
import type { GtfsFiles } from "../../src/gtfs/tables.ts";

export const lightRailEntry: SystemEntry = { id: "tramway", name: "Harbor Tramway", mode: "tram", defaultOn: true };
export const lightRailSource: SystemSource = { system: "tramway", source: { kind: "url", url: "https://example.org/gtfs.zip" }, routeTypes: ["0"] };
/** The one fare, in dollars. */
export const lightRailFare = 2.25;

const calls = (trip: string, start: number, ...stops: string[]): string[] =>
  stops.map((s, i) => `${trip},${start}:${String(i * 4).padStart(2, "0")}:00,${start}:${String(i * 4).padStart(2, "0")}:00,${s},${i + 1}`);
const RED = ["r1", "r2", "s1", "s2", "s3"];
const BLUE = ["b1", "b2", "s1", "s2", "s3"];

/**
 * Two lines of five stops. They share s1 to s3, on one track into downtown, and each has a branch of its own with a
 * stop called Mill Street. Direction 0 is to downtown. Trip r-in also calls at "ghost", which stops.txt doesn't have.
 */
export const lightRailFeed: GtfsFiles = {
  "agency.txt": "agency_id,agency_name,agency_url,agency_timezone\nHT,Harbor Tramway,https://example.org,America/Denver\n",
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon",
    "r1,West Pier,40,-100.03",
    "r2,Mill Street,40.01,-100.015",
    "b1,East Pier,40,-99.97",
    "b2,Mill Street,40.01,-99.985",
    "s1,Junction,40.02,-100",
    "s2,Market,40.03,-100",
    "s3,City Hall,40.04,-100",
  ].join("\n"),
  "routes.txt": "route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color\nR,HT,Red,Red Line,0,CC0000,FFFFFF\nB,HT,Blue,Blue Line,0,,\n",
  "trips.txt": [
    "route_id,service_id,trip_id,direction_id,shape_id,trip_headsign",
    "R,d1,r-in,0,red-in,Downtown",
    "R,d1,r-out,1,red-out,Harbor",
    "B,d2,b-in,0,blue-in,Downtown",
    "B,d2,b-out,1,blue-out,Harbor",
  ].join("\n"),
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    ...calls("r-in", 8, ...RED, "ghost"),
    ...calls("r-out", 9, ...[...RED].reverse()),
    ...calls("b-in", 8, ...BLUE),
    ...calls("b-out", 9, ...[...BLUE].reverse()),
  ].join("\n"),
  "calendar_dates.txt": "service_id,date,exception_type\nd1,20260302,1\nd1,20260301,1\nd2,20260301,1\n",
  "shapes.txt": [
    "shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence",
    "red-in,-100.03,40,1", "red-in,-100,40.02,2", "red-in,-100,40.04,3",
    "red-out,-100,40.04,1", "red-out,-100,40.02,2", "red-out,-100.03,40,3",
    "blue-in,-99.97,40,1", "blue-in,-100,40.02,2", "blue-in,-100,40.04,3",
    "blue-out,-100,40.04,1", "blue-out,-100,40.02,2", "blue-out,-99.97,40,3",
  ].join("\n"),
  "fare_attributes.txt": `fare_id,price,currency_type,payment_method,transfers\nride,${lightRailFare},USD,0,\n`,
};
