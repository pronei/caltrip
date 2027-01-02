// A synthetic feed for the tests: invented stations, trains and fares, never shown to a rider.
import type { GtfsFiles } from "../../src/gtfs/parse.ts";

/** A two-station, two-train feed in the shape 511 publishes for Caltrain. */
export const caltrainFeed: GtfsFiles = {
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

/** A parent station and its two platforms, as rows of stops.txt. */
const station = (id: string, name: string, lat: number, lon: number, zone: number): string[] => [
  `${id},${name} Caltrain Station,${lat},${lon},10,1,`,
  `${id}-n,${name} Caltrain Station Northbound,${lat},${lon},${zone},0,${id}`,
  `${id}-s,${name} Caltrain Station Southbound,${lat},${lon},${zone},0,${id}`,
];
/** One trip's rows of stop_times.txt, from "stop arrival departure" (either time may be "-", for empty). */
const calls = (trip: string, ...stops: string[]): string[] =>
  stops.map((s, i) => [trip, ...s.split(" ").map((v) => (v === "-" ? "" : v)), i + 1].join(","));

/**
 * A bigger feed for the goldens, with what `caltrainFeed` leaves out: every service and every short station name, rows
 * in no useful order, fares that differ by direction, a station no fare reaches, reduced fares, calendar names, added
 * days and a service that runs only on them, shapes that bend, and zones past 9. The station and route names are ones
 * the parser looks up; where the stations stand, their zones, the trains, dates and prices are invented.
 */
export const caltrainFeedWithRiders: GtfsFiles = {
  ...caltrainFeed,
  // California Avenue is the further north but comes after North on the line, so latitude alone orders them wrongly.
  // No train calls at both California Avenue and Mountain View: there latitude decides.
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,zone_id,location_type,parent_station",
    ...station("mv", "Mountain View", 37.15, -122.05, 20),
    "E1,Elevator: South Caltrain Station Northbound,37.1,-122.0,20,2,south",
    ...station("sj", "San Jose Diridon", 37, -121.9, 40),
    ...station("south", "South", 37.1, -122, 20),
    ...station("cal", "California Avenue", 37.3, -122.08, 20),
    ...station("ssf", "South San Francisco", 37.4, -122.3, 10),
    ...station("north", "North", 37.2, -122.1, 10),
    ...station("22", "22nd Street", 37.45, -122.35, 10),
    ...station("sf", "San Francisco", 37.5, -122.4, 10),
  ].join("\n"),
  // Limited is known by its short name, the others by their ids.
  "routes.txt": [
    "route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color",
    "South County,CT,South County,,2,FEF0B5,000000",
    "Local Weekend,CT,Local Weekend,,2,D3D3D3,000000",
    "R2,CT,Limited,,2,00A0B0,",
    "Local Weekday,CT,Local Weekday,,2,,",
    "Express,CT,Express,,2,CE202F,FFFFFF",
  ].join("\n"),
  // Not in the order the schedule lists them. 501 and 401 leave together; 501 overtakes. 801 has no short name, so its number is its id's.
  "trips.txt": [
    "route_id,service_id,trip_id,direction_id,shape_id,trip_short_name",
    "Local Weekday,wk,M102,0,,M102",
    "Local Weekend,holiday,T601,1,,601",
    "South County,wk,S801,1,,",
    "Express,wk,501,1,s1,501",
    "R2,wk,401,1,s2,401",
  ].join("\n"),
  // Each trip's last call first.
  "stop_times.txt": [
    ...calls("501", "sf-s 6:00:00 6:00:00", "north-s 6:10:00 6:11:00", "mv-s 6:15:00 6:15:00", "south-s 6:20:00 6:21:00", "sj-s 6:30:00 6:30:00"),
    ...calls("401", "sf-s 6:00:00 6:00:00", "22-s 6:05:00 6:05:00", "ssf-s 6:12:00 6:12:00", "north-s 6:20:00 6:20:00", "cal-s 6:26:00 6:26:00", "south-s 6:40:00 6:40:00", "sj-s 6:55:00 -"),
    ...calls("S801", "south-s - 17:00:00", "sj-s 17:12:00 17:12:00"),
    ...calls("T601", "sf-s 9:00:00 9:00:00", "ssf-s 9:12:00 9:12:00", "north-s 9:20:00 9:20:00"),
    ...calls("M102", "south-n 23:50:00 23:50:00", "cal-n 24:02:00 24:02:00", "north-n 24:10:00 24:10:00", "22-n 24:25:00 24:25:00", "sf-n 24:31:00 24:31:00"),
    "trip_id,stop_id,arrival_time,departure_time,stop_sequence",
  ].reverse().join("\n"),
  // No rule reaches zone 4. "Special" has no zone number, so the rule that names it prices nothing.
  "farezone_attributes.txt": "zone_id,zone_name\n10,Zone 2-North\n20,Zone 10-South\n40,Zone 4-End\n90,Special\n",
  // f2 is north to south, f3 the way back.
  "fare_attributes.txt": "fare_id,price,currency_type,payment_method,transfers\nf3,5.75,USD,1,\nf1,4.00,USD,1,\nf2,6.25,USD,1,\n",
  "fare_rules.txt": "fare_id,route_id,origin_id,destination_id\nf3,,20,10\nf2,,10,20\nf1,,20,20\nf1,,10,10\nf1,,10,90\n",
  // Category 9 has a price but no name, so its id stands in.
  "rider_categories.txt": "rider_category_id,rider_category_description\n2,Youth\n1,Senior\n",
  "fare_rider_categories.txt": "fare_id,rider_category_id,price\nf3,2,2.85\nf2,2,3.10\nf1,2,2.00\nf1,1,1.75\nf2,1,3.05\nf3,1,2.80\nf1,9,0.50\n",
  "calendar_attributes.txt": "service_id,service_description\nwk,Weekday\nholiday,Holiday extra\n",
  // Dates out of order; "holiday" is in no row of calendar.txt.
  "calendar_dates.txt": "service_id,date,exception_type\nwk,20261126,2\nwk,20260704,2\nwk,20261212,1\nwk,20260214,1\nholiday,20261126,1\n",
  // s2 before s1, s1's points out of order and its bend far enough out to be kept.
  "shapes.txt": [
    "shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence",
    "s2,-122.0,37.1,1",
    "s2,-122.1,37.2,2",
    "s1,-122.0,37.1,10",
    "s1,-122.0712345,37.1412345,2",
    "s1,-122.1,37.2,1",
  ].join("\n"),
};
