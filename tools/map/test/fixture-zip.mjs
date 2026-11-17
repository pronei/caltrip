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
