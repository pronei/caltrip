// Builds tiny GTFS zips for the tests, so no binary fixtures are committed: files in, zip bytes out (deflate, which
// lib/zip.mjs reads). These feeds are invented for the tests and never reach apps/web.
import { crc32, deflateRawSync } from "node:zlib";
import { distance } from "../lib/geo.mjs";
import { BAY_BBOX } from "../lib/paths.mjs";

// Five invented Caltrain stations; Millbrae is 60 m north of the fixture's BART parent station; Hillsdale is an Express stop.
const at = { "san-francisco": [-122.3942, 37.7766], millbrae: [-122.4, 37.60054], belmont: [-122.2766, 37.5203], hillsdale: [-122.2975, 37.5375], "palo-alto": [-122.1649, 37.4436] };
export const caltrainIds = Object.keys(at);
const express = new Set(["san-francisco", "millbrae", "hillsdale", "palo-alto"]);
const caltrain = {
  line: caltrainIds.map((id) => at[id]),
  stations: caltrainIds.map((id, i) => ({ id, name: id, at: at[id], measure: caltrainIds.slice(0, i).reduce((m, x, j) => m + distance(at[x], at[caltrainIds[j + 1]]), 0), express: express.has(id) })),
};
/** readNetwork's options for the regional feed below. */
export const networkOpts = { caltrain, weekday: "20261125", saturday: "20261128", sunday: "20261129", built: "2026-11-24T00:00:00Z", bbox: BAY_BBOX };

export function zip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), body = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc32(raw), 16); cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(offset, 42);
    locals.push(local, n, body);
    central.push(cd, n);
    offset += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const csv = (header, lines) => `${header}\n${lines.join("\n")}\n`;

/**
 * `regional({ wide: true })`'s extra lines, so every operator, route type and short name lib/network.mjs reads has one:
 * [agency, short name, long name, route type, colour, service, direction 0's stops as [id, name, lat, lon]].
 * Muni's F is a streetcar the network leaves out. VTA's Blue and Green share two stations.
 */
const WIDE = [
  ["BA", "Yellow-N", "Antioch - Airport", "2", "FFFF33", "wk", [["Y1", "Yellow South", 37.70, -122.20], ["Y2", "Yellow North", 37.72, -122.18]]],
  ["BA", "Green-N", "Berryessa - Daly City", "400", "339933", "wk", [["G1", "Green South", 37.50, -121.95], ["G2", "Green North", 37.52, -121.97]]],
  ["BA", "Blue-N", "Dublin - Daly City", "401", "0099CC", "wk", [["B1", "Blue East", 37.70, -121.90], ["B2", "Blue West", 37.69, -122.08]]],
  ["SC", "Blue", "Santa Teresa - Baypointe", "0", "00A5E5", "wk", [["V1", "Almaden Station", 37.33, -121.89], ["V2", "Civic Center Station", 37.35, -121.90], ["V3", "Baypointe Station", 37.41, -121.94]]],
  ["SC", "Green", "Winchester - Alum Rock", "900", "75C044", "wk", [["V0", "Winchester Station", 37.29, -121.95], ["V1", "Almaden Station", 37.33, -121.89], ["V2", "Civic Center Station", 37.35, -121.90]]],
  ["SF", "J", "Church", "0", "A96614", "wk", [["J1", "Church St & 24th St", 37.7516, -122.4273], ["J2", "Church St & 18th St", 37.7614, -122.4283]]],
  ["SF", "K", "Ingleside", "0", "437C93", "wk", [["K1", "Ocean Ave & Lee Ave", 37.7238, -122.4542], ["K2", "West Portal Ave & 14th Ave", 37.7387, -122.4675]]],
  ["SF", "L", "Taraval", "0", "942D83", "wk", [["L1", "Taraval St & 46th Ave", 37.7418, -122.5048], ["L2", "Taraval St & 22nd Ave", 37.7430, -122.4798]]],
  ["SF", "M", "Ocean View", "900", "008547", "wk", [["M1", "San Jose Ave & Geneva Ave", 37.7206, -122.4467], ["M2", "19th Ave & Holloway Ave", 37.7211, -122.4753]]],
  ["SF", "T", "Third Street", "0", "BF2B45", "wk", [["T1", "Third St & 20th St", 37.7604, -122.3886], ["T2", "Third St & Evans Ave", 37.7427, -122.3880]]],
  ["SF", "F", "Market & Wharves", "0", "F0E68C", "wk", [["F1", "Market St & Noe St", 37.7644, -122.4330], ["F2", "Market St & 7th St", 37.7806, -122.4120]]],
  ["SB", "VJO", "Vallejo", "1200", "", "we", [["VAL", "Vallejo Ferry Terminal", 38.10, -122.263], ["SFG", "Downtown Ferry Terminal Gate G", 37.7965, -122.392]]],
  ["SB", "HB", "Harbor Bay", "4", "00FF00", "wk", [["HBT", "Harbor Bay Ferry Terminal", 37.7365, -122.2573], ["SFG", "Downtown Ferry Terminal Gate G", 37.7965, -122.392]]],
  ["AM", "SJ", "Long Distance", "102", "112233", "su", [["D1", "Distance South", 37.20, -121.80], ["D2", "Distance North", 37.25, -121.82]]],
  ["CE", "X1", "Railway Service", "100", "223344", "wk", [["X1", "Railway South", 37.10, -121.70], ["X2", "Railway North", 37.15, -121.72]]],
  ["AM", "X2", "Regional Service", "106", "334455", "sa", [["X3", "Regional South", 37.00, -121.60], ["X4", "Regional North", 37.05, -121.62]]],
].map(([agency, short, long, type, color, service, stops]) => ({
  route: `${agency}:${short},${agency},${short},${long},${type},${color},`,
  trip: `${agency}:${short},${service},${agency}:w-${short},0,,${long}`,
  stops: stops.map(([id, name, lat, lon]) => `${agency}:${id},${name},${lat},${lon},0,`),
  times: stops.map(([id], i) => `${agency}:w-${short},1${i}:00:00,1${i}:00:00,${agency}:${id},${i + 1},,`),
}));

/**
 * A regional-shaped feed (511 operator RG): ids carry the operator prefix, as 511's regional bundle writes them.
 * BART publishes a route per direction under one colour; Muni's N runs out 1 km and back along the same street; a Muni
 * bus is to be ignored; a Golden Gate ferry has no shape and runs only on Saturdays; VTA (SC) runs buses only, no light
 * rail. Near Palo Alto, a SamTrans route runs every day and a shuttle only at weekends; at San Jose Diridon, eight VTA
 * bus routes stop (for the connection cards). Regional rail's two lines (ACE and Capitol Corridor, no colours) share three
 * stations and part at the third, which each calls by its own stop and name ("Rail Fork", "Rail Fork Station"); a third Muni N trip makes its middle stop the busiest (for rank).
 * `wide` adds the lines of WIDE above.
 * `reverse` writes every table's rows in reverse order, to show nothing depends on row order.
 */
export const regional = ({ reverse = false, wide = false } = {}) => {
  const more = (rows) => (wide ? [...new Set(WIDE.flatMap(rows))] : []);
  const t = (header, lines) => csv(header, reverse ? [...lines].reverse() : lines);
  return zip({
    "agency.txt": t("agency_id,agency_name,agency_url,agency_timezone", ["BA,BART,https://www.bart.gov,America/Los_Angeles", "SF,Muni,https://www.sfmta.com,America/Los_Angeles", "GF,Golden Gate Ferry,https://www.goldengate.org,America/Los_Angeles", "CT,Caltrain,https://www.caltrain.com,America/Los_Angeles", "SM,SamTrans,https://www.samtrans.com,America/Los_Angeles", "CM,Commute.org,https://commute.org,America/Los_Angeles", "SC,VTA,https://www.vta.org,America/Los_Angeles", "CE,ACE,https://acerail.com,America/Los_Angeles", "AM,Capitol Corridor,https://www.capitolcorridor.org,America/Los_Angeles"]),
    "feed_info.txt": t("feed_publisher_name,feed_start_date,feed_end_date,feed_version", ["511 SF Bay,20261101,20270131,FIXTURE-RG-1"]),
    "calendar.txt": t("service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date", [
      "wk,1,1,1,1,1,0,0,20261101,20270131",
      "sa,0,0,0,0,0,1,0,20261101,20270131",
      "su,0,0,0,0,0,0,1,20261101,20270131",
      "we,0,0,0,0,0,1,1,20261101,20270131",
    ]),
    "routes.txt": t("route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_url", [
      "BA:Red-N,BA,Red-N,Richmond - Millbrae,1,FF0000,",
      "BA:Red-S,BA,Red-S,Millbrae - Richmond,1,FF0000,",
      "SF:N,SF,N,Judah,0,005B95,",
      "SF:22,SF,22,Fillmore,3,,",
      "GF:LARK,GF,LSSF,Larkspur Ferry,4,,",
      "SC:Event-Green,SC,Event-Green,,0,379400,",
      "CT:L1,CT,L1,Local,2,,",
      "SM:ECR,SM,ECR,El Camino Real,3,,https://www.samtrans.com/ecr",
      "CM:SHT,CM,SHT,Weekend shuttle,2,,",
      "CE:ACE,CE,ACE,Altamont Corridor Express,2,,",
      "AM:CC,AM,CC,Capitol Corridor,2,,",
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `SC:D${i},SC,D${i},,3,,`),
      ...more((l) => l.route),
    ]),
    "shapes.txt": t("shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence", [
      ...[0, 1, 2, 3, 4].map((i) => `BA:sh1,${(37.6 + i * 0.01).toFixed(2)},${(-122.4 + i * 0.01).toFixed(2)},${i + 1}`),
      ...[0, 1, 2, 3, 4].map((i) => `BA:sh2,${(37.64 - i * 0.01).toFixed(2)},${(-122.36 - i * 0.01).toFixed(2)},${i + 1}`),
      "SF:shN,37.76,-122.5,1", "SF:shN,37.76,-122.4943,2", "SF:shN,37.76,-122.48864,3", "SF:shN,37.76001,-122.4943,4", "SF:shN,37.76001,-122.5,5",
    ]),
    "stops.txt": t("stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station", [
      "BA:MLBR,Millbrae,37.6,-122.4,1,",
      "BA:MLBR-1,Millbrae Platform 1,37.6,-122.4,0,BA:MLBR",
      "BA:MLBR-2,Millbrae Platform 2,37.60002,-122.40002,0,BA:MLBR",
      "BA:SBRN,San Bruno,37.62,-122.38,0,",
      "BA:SSAN,South San Francisco,37.64,-122.36,0,",
      "BA:YARD,Yard (not a public stop),37.641,-122.359,0,",
      "SF:A,Judah St & La Playa,37.76,-122.5,0,",
      "SF:A1,Judah St & La Playa,37.76018,-122.5,0,",
      "SF:B,Judah St & 34th Ave,37.76,-122.48864,0,",
      "SF:C,Judah St & 40th Ave,37.76001,-122.4943,0,",
      "SF:BUS,Fillmore St & Geary Blvd,37.7843,-122.4331,0,",
      "GF:LARK,Larkspur Ferry Terminal,37.945,-122.51,0,",
      "GF:SFFB,San Francisco Ferry Building,37.7955,-122.3933,0,",
      "CT:70011,Millbrae Caltrain,37.6005,-122.4003,0,",
      "SM:PA1,University Ave & Palo Alto Station,37.4437,-122.1650,0,",
      "SC:SJ1,Diridon Station Bay 1,37.3296,-121.903,0,",
      "SC:SJ2,Diridon Station Bay 2,37.3298,-121.9028,0,",
      "CE:R1,Rail South,37.40,-122.00,0,",
      "CE:R2,Rail Middle,37.45,-122.00,0,",
      "CE:R3,Rail Fork,37.50,-122.00,0,",
      "CE:R4,Ace End,37.55,-121.95,0,",
      "AM:R3,Rail Fork Station,37.50003,-122.00002,0,",
      "AM:R5,Corridor Quiet,37.55,-122.05,0,",
      "AM:R6,Corridor End,37.60,-122.05,0,",
      ...more((l) => l.stops),
    ]),
    "trips.txt": t("route_id,service_id,trip_id,direction_id,shape_id,trip_headsign", [
      "BA:Red-N,wk,BA:r1,0,BA:sh1,Richmond",
      "BA:Red-S,wk,BA:r2,1,BA:sh2,Millbrae",
      "SF:N,wk,SF:n1,0,SF:shN,Ocean Beach",
      "SF:N,wk,SF:n2,1,SF:shN,Caltrain",
      "SF:N,wk,SF:n3,0,SF:shN,Ocean Beach",
      "SF:22,wk,SF:b1,0,,Marina",
      "GF:LARK,sa,GF:f1,0,,Larkspur",
      "SC:Event-Green,sa,SC:ev1,0,,Great America",
      "CT:L1,wk,CT:c1,0,,San Jose",
      "CE:ACE,wk,CE:a1,0,,Ace End",
      "AM:CC,wk,AM:c1,0,,Corridor End",
      ...[1, 2, 3, 4].map((i) => `SM:ECR,wk,SM:e${i},0,,Palo Alto`),
      ...[1, 2, 3, 4].map((i) => `SM:ECR,sa,SM:es${i},0,,Palo Alto`),
      ...[1, 2, 3, 4].map((i) => `CM:SHT,we,CM:s${i},0,,Palo Alto`),
      ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((r) => [1, 2, 3, 4].map((i) => `SC:D${r},wk,SC:d${r}-${i},0,,San Jose`)),
      ...more((l) => l.trip),
    ]),
    "stop_times.txt": t("trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type", [
      "BA:r1,08:00:00,08:00:00,BA:MLBR-1,1,,", "BA:r1,08:05:00,08:05:00,BA:SBRN,2,,", "BA:r1,08:10:00,08:10:00,BA:SSAN,3,,", "BA:r1,08:15:00,08:15:00,BA:YARD,4,1,1",
      "BA:r2,09:00:00,09:00:00,BA:SSAN,1,,", "BA:r2,09:05:00,09:05:00,BA:SBRN,2,,", "BA:r2,09:10:00,09:10:00,BA:MLBR-2,3,,",
      "SF:n1,10:00:00,10:00:00,SF:A,1,,", "SF:n1,10:05:00,10:05:00,SF:B,2,,", "SF:n1,10:08:00,10:08:00,SF:C,3,,",
      "SF:n2,11:00:00,11:00:00,SF:B,1,,", "SF:n2,11:06:00,11:06:00,SF:A1,2,,",
      "SF:n3,12:00:00,12:00:00,SF:B,1,,", "SF:n3,12:03:00,12:03:00,SF:C,2,,",
      "CE:a1,06:00:00,06:00:00,CE:R1,1,,", "CE:a1,06:10:00,06:10:00,CE:R2,2,,", "CE:a1,06:20:00,06:20:00,CE:R3,3,,", "CE:a1,06:30:00,06:30:00,CE:R4,4,,",
      "AM:c1,07:00:00,07:00:00,CE:R1,1,,", "AM:c1,07:10:00,07:10:00,CE:R2,2,,", "AM:c1,07:20:00,07:20:00,AM:R3,3,,", "AM:c1,07:30:00,07:30:00,AM:R5,4,,", "AM:c1,07:40:00,07:40:00,AM:R6,5,,",
      "SF:b1,12:00:00,12:00:00,SF:BUS,1,,", "SF:b1,12:10:00,12:10:00,SF:A,2,,",
      "GF:f1,09:00:00,09:00:00,GF:LARK,1,,", "GF:f1,24:30:00,24:30:00,GF:SFFB,2,,",
      "CT:c1,07:00:00,07:00:00,CT:70011,1,,", "SC:ev1,18:00:00,18:00:00,SC:SJ1,1,,", "SC:ev1,18:20:00,18:20:00,SM:PA1,2,,",
      ...[1, 2, 3, 4].flatMap((i) => [`SM:e${i},0${i}:00:00,0${i}:00:00,SM:PA1,1,,`, `SM:es${i},0${i}:00:00,0${i}:00:00,SM:PA1,1,,`, `CM:s${i},0${i}:00:00,0${i}:00:00,SM:PA1,1,,`]),
      ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((r) => [1, 2, 3, 4].map((i) => `SC:d${r}-${i},0${i}:00:00,0${i}:00:00,SC:SJ${(i % 2) + 1},1,,`)),
      ...more((l) => l.times),
    ]),
  });
};
