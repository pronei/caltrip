// The network a Caltrain rider can change to, from 511's regional GTFS (operator RG: every Bay Area agency, one request).
//
//   pnpm --filter @caltrip/map-tools network   → packages/data/generated/network.json
//                                                packages/data/generated/network-timetables.json
//                                                apps/web/public/places/stops.json
//   --gtfs-rg=<zip>    a local feed instead of downloading one (TRANSIT_511_API_KEY; --refresh downloads again)
//   --gtfs-bart=<zip>  the same for BART's own GTFS (no key), whose platform ids go beside the regional ones
//   --out=<dir>        writes the three files into one folder instead (the tests do)
//   --today=YYYY-MM-DD the day the service dates are counted from (default: today in California)
//
// The rules are in lib/network.mjs and docs/data/network.md › Network. Caltrain's line and stations come from
// apps/web/src/map/data/corridor.json (build-corridor.mjs) with names and Express stops from @caltrip/data; the hand-kept exceptions
// to the 450 m interchange rule from interchanges.json. Nothing else is typed by hand. A rebuild from the same feed
// on the same day writes the same bytes: `about.built` is that day, not the clock.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { bartFeed, feed, openZip, serviceDates } from "./lib/gtfs.mjs";
import { bartPlatformIds, readNetwork, searchStops } from "./lib/network.mjs";
import { BAY_BBOX, BBOX, DATA_GENERATED, MAP_DATA, REPO, TOOLS, WEB } from "./lib/paths.mjs";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const outDir = arg("out");
const files = {
  network: outDir ? join(outDir, "network.json") : join(DATA_GENERATED, "network.json"),
  timetables: outDir ? join(outDir, "network-timetables.json") : join(DATA_GENERATED, "network-timetables.json"),
  stops: outDir ? join(outDir, "stops.json") : join(WEB, "public/places/stops.json"),
};
const today = arg("today") ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`--today=${today}: expected YYYY-MM-DD`);

const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const corridor = json(join(MAP_DATA, "corridor.json"));
const timetable = new Map(json(join(REPO, "packages/data/generated/caltrain.json")).stations.map((s) => [s.id, s]));
const caltrain = { line: corridor.line, stations: corridor.stations.map((s) => ({ id: s.id, name: timetable.get(s.id)?.name ?? s.id, at: s.at, measure: s.measure, express: Boolean(timetable.get(s.id)?.express) })) };
const overrides = json(join(TOOLS, "interchanges.json"));

const file = await feed("RG");
// 511's regional bundle has no feed_info.txt version: its fingerprint names it instead.
const fingerprint = `sha256:${createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12)}`;
// BART's own GTFS (public, no key): its platform ids, which its real-time feed names stops by (#189).
const bartZip = await openZip(await bartFeed());
let bartIds;
try {
  bartIds = await bartPlatformIds(bartZip);
} finally {
  await bartZip.close();
}
const zip = await openZip(file);
let built;
try {
  const dates = await serviceDates(zip, new Date(`${today}T12:00:00Z`));
  built = await readNetwork(zip, { caltrain, ...dates, overrides, built: today, bbox: BAY_BBOX, version: fingerprint, bartIds });
} finally {
  await zip.close();
}
const { network, timetables, notes } = built;

// One line, one station, one trip per line of text, so a weekly refresh diffs by line.
const list = (items) => (items.length ? `[\n${items.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]` : "[]");
const networkText = `{
"about": ${JSON.stringify(network.about)},
"systems": [
${network.systems.map((s) => `  {"id": ${JSON.stringify(s.id)}, "operators": ${JSON.stringify(s.operators)},\n  "lines": ${list(s.lines)},\n  "stations": ${list(s.stations)}}`).join(",\n")}
],
"interchanges": ${JSON.stringify(network.interchanges)}
}
`;
const timetablesText = `{
"about": ${JSON.stringify(timetables.about)},
"trips": ${timetables.trips.length ? `[\n${timetables.trips.map((t) => JSON.stringify(t)).join(",\n")}\n]` : "[]"}
}
`;
const search = searchStops(network, BBOX);
const stopsText = `{"about":${JSON.stringify(search.about)},\n"stops":[\n${search.stops.map((s) => JSON.stringify(s)).join(",\n")}\n]}\n`;

for (const [file, text] of [[files.network, networkText], [files.timetables, timetablesText], [files.stops, stopsText]]) {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
  console.log(`${relative(REPO, file)}: ${(text.length / 1024).toFixed(1)} KB, ${(gzipSync(text, { level: 9 }).length / 1024).toFixed(1)} KB gzip`);
}
console.log(`feed RG ${network.about.version}; service dates ${network.about.weekday} (weekday), ${network.about.saturday} (Saturday)`);
for (const s of network.systems) console.log(`  ${s.id.padEnd(8)} ${String(s.lines.length).padStart(3)} lines ${String(s.stations.length).padStart(4)} stations  ${s.lines.map((l) => l.name).join(", ")}`);
console.log(`  timetables: ${timetables.trips.length} trips`);
console.log(`  interchanges: ${Object.entries(network.interchanges).map(([k, v]) => `${k} ${v.join("+")}`).join(", ")}`);
for (const n of notes) console.log(`  note: ${n}`);
