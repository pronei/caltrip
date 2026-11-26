// Builds tiny GTFS zips for the tests, so no binary fixtures are committed: files in, zip bytes out (deflate, which
// lib/zip.mjs reads). These feeds are invented for the tests and never reach apps/web.
import { crc32, deflateRawSync } from "node:zlib";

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

/** A BART-shaped feed: parent stations with platforms, one rail route, one bus route, a station outside the corridor. */
export const bart = () => zip({
  "feed_info.txt": csv("feed_publisher_name,feed_start_date,feed_end_date,feed_version", ["511 SF Bay,20261101,20270131,FIXTURE-BA-7"]),
  "routes.txt": csv("route_id,route_short_name,route_type", ["R,Red,1", "B,Bus,3"]),
  "trips.txt": csv("route_id,service_id,trip_id", ["R,wk,t1", "R,wk,t2", "B,wk,b1"]),
  "stops.txt": csv("stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station", [
    "FRMT,Fremont,37.5574,-121.9764,1,",
    "FRMT_1,Fremont Platform 1,37.5575,-121.9765,0,FRMT",
    "FRMT_2,Fremont Platform 2,37.5573,-121.9763,0,FRMT",
    "UCTY,Union City,37.5907,-122.0173,1,",
    "UCTY_1,Union City Platform 1,37.5908,-122.0172,0,UCTY",
    "RICH,Richmond,37.9369,-122.3534,1,",
    "RICH_1,Richmond Platform 1,37.9370,-122.3533,0,RICH",
    "UNSERVED,Unserved Parent,37.5,-122.0,1,",
    "BUS1,Bus Stop,37.4,-122.0,0,",
  ]),
  "stop_times.txt": csv("trip_id,stop_id,stop_sequence", ["t1,RICH_1,1", "t1,UCTY_1,2", "t1,FRMT_1,3", "t2,FRMT_2,1", "t2,UCTY_1,2", "b1,BUS1,1"]),
});

/** A VTA-shaped feed: light rail stops with no parents (a platform per direction), a bus route, an all-capitals name. */
export const vta = () => zip({
  "feed_info.txt": csv("feed_publisher_name,feed_start_date,feed_end_date,feed_version", ["511 SF Bay,20261101,20270131,FIXTURE-SC-3"]),
  "routes.txt": csv("route_id,route_short_name,route_type", ["902,Green,0", "22,22,3"]),
  "trips.txt": csv("route_id,service_id,trip_id", ["902,wk,g1", "902,wk,g2", "22,wk,b1"]),
  "stops.txt": csv("stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station", [
    "1001,Orchard Station,37.3868,-121.9403,0,",
    "1002,Orchard Station,37.3869,-121.9404,0,",
    "1003,KARINA,37.3911,-121.9461,0,",
    '1004,"Tasman, Great America",37.4094,-121.9345,0,',
    "1005,Winchester Station,37.2837,-121.9507,0,",
    "2001,El Camino & Main,37.3,-122.0,0,",
  ]),
  "stop_times.txt": csv("trip_id,stop_id,stop_sequence", ["g1,1001,1", "g1,1003,2", "g1,1004,3", "g1,1005,4", "g2,1002,1", "g2,1003,2", "b1,2001,1"]),
});

/**
 * A regional-shaped feed (511 operator RG): ids carry the operator prefix, as 511's regional bundle writes them.
 * BART publishes a route per direction under one colour; Muni's N runs out 1 km and back along the same street; a Muni
 * bus is to be ignored; a Golden Gate ferry has no shape and runs only on Saturdays; there is no VTA (SC) at all.
 * `reverse` writes every table's rows in reverse order, to show nothing depends on row order.
 */
export const regional = ({ reverse = false } = {}) => {
  const t = (header, lines) => csv(header, reverse ? [...lines].reverse() : lines);
  return zip({
    "agency.txt": t("agency_id,agency_name,agency_url,agency_timezone", ["BA,BART,https://www.bart.gov,America/Los_Angeles", "SF,Muni,https://www.sfmta.com,America/Los_Angeles", "GF,Golden Gate Ferry,https://www.goldengate.org,America/Los_Angeles", "CT,Caltrain,https://www.caltrain.com,America/Los_Angeles", "SM,SamTrans,https://www.samtrans.com,America/Los_Angeles"]),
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
      "GF:LARK,GF,,Larkspur Ferry,4,,",
      "CT:L1,CT,L1,Local,2,,",
      "SM:ECR,SM,ECR,El Camino Real,3,,https://www.samtrans.com/ecr",
      "SM:SHT,SM,SHT,Weekend shuttle,3,,",
      "SM:292,SM,292,,3,,",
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
      "SF:A,Judah St & La Playa,37.76,-122.5,0,",
      "SF:A1,Judah St & La Playa,37.76018,-122.5,0,",
      "SF:B,Judah St & 34th Ave,37.76,-122.48864,0,",
      "SF:C,Judah St & 40th Ave,37.76001,-122.4943,0,",
      "SF:BUS,Fillmore St & Geary Blvd,37.7843,-122.4331,0,",
      "GF:LARK,Larkspur Ferry Terminal,37.945,-122.51,0,",
      "GF:SFFB,San Francisco Ferry Building,37.7955,-122.3933,0,",
      "CT:70011,Millbrae Caltrain,37.6005,-122.4003,0,",
      "SM:PA1,University Ave & Palo Alto Station,37.4437,-122.1650,0,",
      "SM:SJ1,Diridon Station Bay 1,37.3296,-121.9030,0,",
      "SM:SJ2,Diridon Station Bay 2,37.3298,-121.9028,0,",
    ]),
    "trips.txt": t("route_id,service_id,trip_id,direction_id,shape_id,trip_headsign", [
      "BA:Red-N,wk,BA:r1,0,BA:sh1,Richmond",
      "BA:Red-S,wk,BA:r2,1,BA:sh2,Millbrae",
      "SF:N,wk,SF:n1,0,SF:shN,Ocean Beach",
      "SF:N,wk,SF:n2,1,SF:shN,Caltrain",
      "SF:22,wk,SF:b1,0,,Marina",
      "GF:LARK,sa,GF:f1,0,,Larkspur",
      "CT:L1,wk,CT:c1,0,,San Jose",
      ...[1, 2, 3, 4].map((i) => `SM:ECR,wk,SM:e${i},0,,Palo Alto`),
      ...[1, 2, 3, 4].map((i) => `SM:ECR,sa,SM:es${i},0,,Palo Alto`),
      ...[1, 2, 3, 4].map((i) => `SM:SHT,we,SM:s${i},0,,Palo Alto`),
      ...[1, 2, 3, 4].map((i) => `SM:292,wk,SM:x${i},0,,San Jose`),
    ]),
    "stop_times.txt": t("trip_id,arrival_time,departure_time,stop_id,stop_sequence", [
      "BA:r1,08:00:00,08:00:00,BA:MLBR-1,1", "BA:r1,08:05:00,08:05:00,BA:SBRN,2", "BA:r1,08:10:00,08:10:00,BA:SSAN,3",
      "BA:r2,09:00:00,09:00:00,BA:SSAN,1", "BA:r2,09:05:00,09:05:00,BA:SBRN,2", "BA:r2,09:10:00,09:10:00,BA:MLBR-2,3",
      "SF:n1,10:00:00,10:00:00,SF:A,1", "SF:n1,10:05:00,10:05:00,SF:B,2", "SF:n1,10:08:00,10:08:00,SF:C,3",
      "SF:n2,11:00:00,11:00:00,SF:B,1", "SF:n2,11:06:00,11:06:00,SF:A1,2",
      "SF:b1,12:00:00,12:00:00,SF:BUS,1", "SF:b1,12:10:00,12:10:00,SF:A,2",
      "GF:f1,09:00:00,09:00:00,GF:LARK,1", "GF:f1,24:30:00,24:30:00,GF:SFFB,2",
      "CT:c1,07:00:00,07:00:00,CT:70011,1",
      ...[1, 2, 3, 4].flatMap((i) => [`SM:e${i},0${i}:00:00,0${i}:00:00,SM:PA1,1`, `SM:es${i},0${i}:00:00,0${i}:00:00,SM:PA1,1`, `SM:s${i},0${i}:00:00,0${i}:00:00,SM:PA1,1`]),
      ...[1, 2, 3, 4].map((i) => `SM:x${i},0${i}:00:00,0${i}:00:00,SM:SJ${(i % 2) + 1},1`),
    ]),
  });
};
