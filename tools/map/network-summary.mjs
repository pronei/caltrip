// What a network refresh changed, for the network-refresh workflow's PR: lines and stations per system, and the
// connection cards' routes added and removed per station. Compares main's copies in <before-dir> with the files now
// built. Prints Markdown; with GITHUB_OUTPUT set, also writes `changed=true|false`, where a refresh that only moved
// the service dates and the build day (`about`, connections' dates) counts as no change.
//
//   node tools/map/network-summary.mjs <before-dir>
//   <before-dir> holds network.json, network-timetables.json, stops.json, connections.json and connections/ as on main.
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_GENERATED, MAP_DATA, PUBLIC_MAP, WEB } from "./lib/paths.mjs";

const before = process.argv[2];
if (!before) throw new Error("usage: network-summary.mjs <before-dir>");
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);
const now = {
  network: read(join(DATA_GENERATED, "network.json")),
  timetables: read(join(DATA_GENERATED, "network-timetables.json")),
  stops: read(join(WEB, "public/places/stops.json")),
  connections: read(join(MAP_DATA, "connections.json")),
};
const was = Object.fromEntries(Object.keys(now).map((k) => [k, read(join(before, `${k === "timetables" ? "network-timetables" : k}.json`))]));

// The data without what moves every week by design.
const strip = (k, text) => {
  if (!text) return null;
  const d = JSON.parse(text);
  if (k === "connections") return JSON.stringify(d.stations);
  if (k === "stops") return JSON.stringify(d.stops);
  delete d.about;
  return JSON.stringify(d);
};
const geo = (dir) => (existsSync(dir) ? Object.fromEntries(readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), "utf8")])) : {});
const geoChanged = JSON.stringify(geo(join(before, "connections"))) !== JSON.stringify(geo(join(PUBLIC_MAP, "connections")));
const changed = geoChanged || Object.keys(now).some((k) => strip(k, now[k]) !== strip(k, was[k]));

const out = [];
const n = JSON.parse(now.network), o = was.network ? JSON.parse(was.network) : { systems: [], interchanges: {} };
out.push(`Feed: 511 regional GTFS (operator RG), version \`${n.about.version}\`; service dates ${n.about.weekday} (weekday) and ${n.about.saturday} (Saturday).`, "");
out.push("| System | Lines | Stations | Lines added | Lines removed |", "| --- | --- | --- | --- | --- |");
for (const s of n.systems) {
  const p = o.systems.find((x) => x.id === s.id) ?? { lines: [], stations: [] };
  const ids = new Set(s.lines.map((l) => l.id)), pids = new Set(p.lines.map((l) => l.id));
  const fmt = (a, b) => (a === b ? `${a}` : `${b} → ${a}`);
  const added = [...ids].filter((x) => !pids.has(x)), removed = [...pids].filter((x) => !ids.has(x));
  out.push(`| ${s.id} | ${fmt(s.lines.length, p.lines.length)} | ${fmt(s.stations.length, p.stations.length)} | ${added.join(", ") || "–"} | ${removed.join(", ") || "–"} |`);
}
for (const id of ["caltrain", "bart", "vta", "muni"]) if (!n.systems.find((s) => s.id === id)?.lines.length) out.push("", `**${id} came out empty.** The check fails; see the run log.`);
const ix = (m) => Object.entries(m).map(([k, v]) => `${k}: ${v.join(", ")}`);
const ixNow = new Set(ix(n.interchanges)), ixWas = new Set(ix(o.interchanges));
const ixDiff = [...[...ixNow].filter((x) => !ixWas.has(x)).map((x) => `+ ${x}`), ...[...ixWas].filter((x) => !ixNow.has(x)).map((x) => `− ${x}`)];
if (ixDiff.length) out.push("", "Interchanges:", ...ixDiff.map((x) => `- ${x}`));

const c = JSON.parse(now.connections), co = was.connections ? JSON.parse(was.connections) : { stations: {} };
const routes = (cards = []) => new Set(cards.flatMap((card) => card.routes.map((r) => `${card.agency} ${r} (${card.days ?? "one Thursday"})`)));
const rows = [];
for (const [station, cards] of Object.entries(c.stations)) {
  const a = routes(cards), b = routes(co.stations[station]);
  const add = [...a].filter((x) => !b.has(x)), rm = [...b].filter((x) => !a.has(x));
  if (add.length || rm.length) rows.push(`| ${station} | ${add.join("; ") || "–"} | ${rm.join("; ") || "–"} |`);
}
out.push("", `Connections (${c.source}):`, "");
if (rows.length) out.push("| Station | Added | Removed |", "| --- | --- | --- |", ...rows);
else out.push("No route added or removed at any station.");
if (!changed) out.push("", "Only the service dates moved: nothing to refresh.");

console.log(out.join("\n"));
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\nversion=${n.about.version}\n`);
