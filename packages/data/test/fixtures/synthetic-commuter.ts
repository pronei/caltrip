// A synthetic commuter line, for tests only: its stations, trains, times and fares are invented and never reach a build.
import type { SystemEntry } from "../../src/core/registry.ts";
import type { SystemSource } from "../../src/core/sources.ts";
import type { GtfsFiles } from "../../src/gtfs/tables.ts";

export const commuterEntry: SystemEntry = { id: "prairie", name: "Prairie Line", mode: "rail", defaultOn: true };
export const commuterSource: SystemSource = { system: "prairie", source: { kind: "url", url: "https://example.org/gtfs.zip" }, routeTypes: ["2"] };

/** A station and its two platforms. The station's own row carries a zone no fare uses, as some feeds publish it. */
const station = (id: string, name: string, lat: number, lon: number, zone: string): string[] => [
  `${id},${name},${lat},${lon},none,1,`,
  `${id}-1,${name} Platform 1,${lat},${lon},${zone},0,${id}`,
  `${id}-2,${name} Platform 2,${lat},${lon},${zone},,${id}`,
];
const calls = (trip: string, ...stops: string[]): string[] => stops.map((s, i) => `${trip},${s.replaceAll(" ", ",")},${(i + 1) * 5}`);

/** Direction 0 runs north to south, from Alder to Dogwood. No train calls at Elder, between Birch and Cedar. No headsigns, so a direction is named by where it ends. */
export const commuterFeed: GtfsFiles = {
  "agency.txt": "agency_id,agency_name,agency_url,agency_timezone\nPL,Prairie Rail District,https://example.org,America/Chicago\n",
  "feed_info.txt": "feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version\nPrairie Rail District,https://example.org,en,20260101,20261231,synthetic-1\n",
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,zone_id,location_type,parent_station",
    ...station("alder", "Alder", 40.3, -100, "A"),
    ...station("birch", "Birch", 40.2, -100.0000004, "B"),
    ...station("cedar", "Cedar", 40.1, -100, "B"),
    ...station("dogwood", "Dogwood", 40, -100.1, "C"),
    ...station("elder", "Elder", 40.15, -100, "B"),
    "lift,Birch lift,40.2,-100,,2,birch",
  ].join("\n"),
  "routes.txt": "route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color\nmain,PL,,Prairie Line,2,1A2B3C,\n",
  "trips.txt": [
    "route_id,service_id,trip_id,direction_id,shape_id,trip_short_name",
    "main,weekday,t101,0,down,101",
    "main,weekday,t103,0,down,103",
    "main,weekday,t102,1,up,102",
    "main,weekday,t104,1,up,104",
  ].join("\n"),
  "stop_times.txt": [
    "trip_id,stop_id,arrival_time,departure_time,stop_sequence",
    ...calls("t101", "alder-1 6:00:00 6:00:00", "birch-1 6:10:00 6:12:00", "cedar-1 6:20:00 6:20:00", "dogwood-1 6:35:00 "),
    ...calls("t103", "alder-1 23:40:00 23:40:00", "cedar-1 23:58:00 23:58:00", "dogwood-1 24:13:00 24:13:00"),
    ...calls("t102", "dogwood-2 7:00:00 7:00:00", "cedar-2 7:15:00 7:15:00", "birch-2 7:25:00 7:25:00", "alder-2 7:35:00 7:35:00"),
    ...calls("t104", "dogwood-2 17:00:00 17:00:00", "cedar-2 17:15:00 17:15:00", "alder-2 17:33:00 17:33:00"),
  ].join("\n"),
  "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweekday,1,1,1,1,1,0,0,20260101,20261231\n",
  "calendar_dates.txt": "service_id,date,exception_type\nweekday,20261126,2\nweekday,20260525,2\n",
  "calendar_attributes.txt": "service_id,service_description\nweekday,Weekday\n",
  // The line bends at Cedar. The point between Alder and Birch is about 8 m off the straight: kept at 4 m, dropped at 15.
  "shapes.txt": [
    "shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence",
    "down,-100,40.3,1", "down,-100.0001,40.25,2", "down,-100,40.1,3", "down,-100.1,40,10",
    "up,-100.1,40,1", "up,-100,40.1,2", "up,-100,40.3,3",
  ].join("\n"),
  "fare_attributes.txt": "fare_id,price,currency_type,payment_method,transfers\none,3.00,USD,1,\ntwo,4.50,USD,1,\nthree,6.00,USD,1,\n",
  "fare_rules.txt": [
    "fare_id,route_id,origin_id,destination_id",
    "one,,A,A", "one,,B,B", "one,,C,C", "two,,A,B", "two,,B,A", "two,,B,C", "two,,C,B", "three,,A,C", "three,,C,A",
  ].join("\n"),
};
