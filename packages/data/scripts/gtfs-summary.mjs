#!/usr/bin/env node
// Summarises what changed between two generated schedules, as Markdown for the refresh PR.
// feed.fetchedAt is ignored: a refetch of the same feed is not a change.
//   node scripts/gtfs-summary.mjs before.json after.json
// Under GitHub Actions it also appends changed=true|false and version=<feed version> to $GITHUB_OUTPUT.
import { readFileSync, appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const LIST_LIMIT = 25;
const j = JSON.stringify;

function load(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Everything but feed.fetchedAt, so two fetches of one feed compare equal. */
function comparable(data) {
  const { fetchedAt: _, ...feed } = data.feed ?? {};
  return { ...data, feed };
}

function byKey(list, key) {
  return new Map((list ?? []).map((item) => [item[key], item]));
}

/** added / removed / changed keys between two maps (or plain objects). */
function diffMaps(before, after) {
  const b = before instanceof Map ? before : new Map(Object.entries(before ?? {}));
  const a = after instanceof Map ? after : new Map(Object.entries(after ?? {}));
  const added = [...a.keys()].filter((k) => !b.has(k));
  const removed = [...b.keys()].filter((k) => !a.has(k));
  const changed = [...a.keys()].filter((k) => b.has(k) && j(a.get(k)) !== j(b.get(k)));
  return { added, removed, changed, b, a };
}

function changedFields(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((k) => j(before[k]) !== j(after[k]));
}

function list(items) {
  if (items.length <= LIST_LIMIT) return items.join(", ");
  return `${items.slice(0, LIST_LIMIT).join(", ")} and ${items.length - LIST_LIMIT} more`;
}

function money(n) {
  return n === undefined ? "none" : `$${n.toFixed(2)}`;
}

function trainLabel(t) {
  return `${t.number} (${t.direction.toUpperCase()}, ${t.service}, \`${t.tripId}\`)`;
}

function trainChange(before, after) {
  const fields = changedFields(before, after);
  const notes = [];
  if (fields.includes("stops")) {
    const bs = before.stops.map((s) => s.stationId).join();
    const as = after.stops.map((s) => s.stationId).join();
    notes.push(bs === as ? "retimed" : "stops changed");
  }
  for (const f of fields) if (f !== "stops") notes.push(`${f} ${j(before[f])} → ${j(after[f])}`);
  return notes.join("; ");
}

function fareLines(label, before, after) {
  const d = diffMaps(before, after);
  const keys = [...d.changed, ...d.added, ...d.removed].sort();
  return keys.map((k) => `  - ${label} zones ${k}: ${money(d.b.get(k))} → ${money(d.a.get(k))}`);
}

export function summarise(before, after) {
  const changed = j(comparable(before)) !== j(comparable(after));
  const out = [];
  const bf = before.feed ?? {};
  const af = after.feed ?? {};
  const version = af.version === bf.version ? `\`${af.version}\` (unchanged)` : `\`${bf.version}\` → \`${af.version}\``;
  out.push(`**Feed version:** ${version}, valid ${af.start}–${af.end}, published by ${af.publisher}.`);
  if (af.fetchedAt) out.push(`**Fetched:** ${af.fetchedAt} (511 datafeeds, operator ${after.operator}).`);
  out.push("");

  if (!changed) {
    out.push("No change to the schedule.");
    return { changed, version: af.version, markdown: out.join("\n") };
  }

  // Stations
  const st = diffMaps(byKey(before.stations, "id"), byKey(after.stations, "id"));
  const stationLines = [
    ...st.added.map((id) => `  - added ${st.a.get(id).name} (\`${id}\`, zone ${st.a.get(id).zone})`),
    ...st.removed.map((id) => `  - removed ${st.b.get(id).name} (\`${id}\`)`),
    ...st.changed.map((id) => `  - ${st.a.get(id).name}: ${changedFields(st.b.get(id), st.a.get(id)).join(", ")} changed`),
  ];
  const stationOrder = (d) => (d.stations ?? []).map((s) => s.id).join();
  if (!stationLines.length && stationOrder(before) !== stationOrder(after)) stationLines.push("  - station order changed");
  out.push(`- **Stations** (${before.stations.length} → ${after.stations.length}): ${stationLines.length ? `${stationLines.length} changed` : "no change"}`);
  out.push(...stationLines);

  // Trips
  const tr = diffMaps(byKey(before.trains, "tripId"), byKey(after.trains, "tripId"));
  out.push(
    `- **Trips** (${before.trains.length} → ${after.trains.length}): ${tr.added.length} added, ${tr.removed.length} removed, ${tr.changed.length} changed`,
  );
  if (tr.added.length) out.push(`  - added: ${list(tr.added.map((id) => trainLabel(tr.a.get(id))))}`);
  if (tr.removed.length) out.push(`  - removed: ${list(tr.removed.map((id) => trainLabel(tr.b.get(id))))}`);
  if (tr.changed.length) {
    out.push(`  - changed: ${list(tr.changed.map((id) => `${trainLabel(tr.a.get(id))} ${trainChange(tr.b.get(id), tr.a.get(id))}`))}`);
  }

  // Fares
  const fares = [
    ...fareLines("adult", before.fares, after.fares),
    ...[...new Set([...Object.keys(before.reducedFares ?? {}), ...Object.keys(after.reducedFares ?? {})])]
      .sort()
      .flatMap((cat) => fareLines(cat, before.reducedFares?.[cat], after.reducedFares?.[cat])),
  ];
  out.push(`- **Fares**: ${fares.length ? `${fares.length} changed` : "no change"}`);
  out.push(...(fares.length > LIST_LIMIT ? [...fares.slice(0, LIST_LIMIT), `  - and ${fares.length - LIST_LIMIT} more`] : fares));

  // Calendars, routes, shapes
  const cal = diffMaps(before.calendars, after.calendars);
  const calParts = [
    cal.added.length && `added ${list(cal.added)}`,
    cal.removed.length && `removed ${list(cal.removed)}`,
    cal.changed.length && `changed ${list(cal.changed)}`,
  ].filter(Boolean);
  out.push(`- **Calendars**: ${calParts.length ? calParts.join("; ") : "no change"}`);

  const rt = diffMaps(byKey(before.routes, "id"), byKey(after.routes, "id"));
  const rtParts = [
    rt.added.length && `added ${list(rt.added)}`,
    rt.removed.length && `removed ${list(rt.removed)}`,
    rt.changed.length && `changed ${list(rt.changed)}`,
  ].filter(Boolean);
  out.push(`- **Routes**: ${rtParts.length ? rtParts.join("; ") : "no change"}`);

  const sh = diffMaps(before.shapes, after.shapes);
  const shTotal = sh.added.length + sh.removed.length + sh.changed.length;
  out.push(
    `- **Shapes**: ${shTotal ? `${sh.added.length} added, ${sh.removed.length} removed, ${sh.changed.length} redrawn` : "no change"}`,
  );

  // Anything else at the top level (operator, agency, timezone, feed dates)
  const known = new Set(["feed", "stations", "routes", "calendars", "trains", "shapes", "fares", "reducedFares"]);
  const other = changedFields(before, after).filter((k) => !known.has(k));
  const feedFields = changedFields(comparable(before).feed, comparable(after).feed).filter((k) => k !== "version");
  if (other.length || feedFields.length) out.push(`- **Other**: ${[...other, ...feedFields.map((k) => `feed.${k}`)].join(", ")} changed`);

  return { changed, version: af.version, markdown: out.join("\n") };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [beforePath, afterPath] = process.argv.slice(2);
  if (!beforePath || !afterPath) {
    console.error("usage: gtfs-summary.mjs before.json after.json");
    process.exit(1);
  }
  const { changed, version, markdown } = summarise(load(beforePath), load(afterPath));
  console.log(markdown);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\nversion=${version}\n`);
}
