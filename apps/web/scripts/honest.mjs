#!/usr/bin/env node
// Nothing illustrative in a production build (WP4, #70): scans a built dist/ (HTML, JSON and the JS bundles) for the
// fixture scenario's real-time layer, which may appear only with PUBLIC_SCENARIO=1. It fails on any of:
//   - the scenario's alerts (titles, bodies, impacts, ids), notices and facilities ("All working");
//   - its tracks ("Trk 4", "track soon") and delays ("4 min late", "+4");
//   - its connecting-agency times (VTA, ACE, Capitol Corridor, Highway 17 next departures);
//   - its moment (Thursday, October 22, 5:57 PM) and any "illustrative" provenance in the data files;
//   - a count on the Alerts tab in the HTML: the build's only count is the scenario's (the live one is written after
//     load from the service, by components/SiteHeader.astro, into a copy of the <template> badge).
// A dist/ built with the scenario on (<meta name="caltrip-scenario">) is skipped unless --all is given (which shows the
// check finding the scenario). Usage: node scripts/honest.mjs [dist] [--all]
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import * as fx from "@caltrip/data/fixtures";

const dist = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "dist";
const all = process.argv.includes("--all");
if (!existsSync(dist)) {
  console.log(`honest: no ${dist}/ to check (run the build first); skipped.`);
  process.exit(0);
}
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|json|js|mjs)$/.test(f)) files.push(p);
  }
})(dist);
const html = files.filter((f) => f.endsWith(".html"));
if (!all && html.some((f) => readFileSync(f, "utf8").includes('name="caltrip-scenario"'))) {
  console.log("honest: this dist/ was built with PUBLIC_SCENARIO=1 (the labelled fixture scenario); skipped.");
  process.exit(0);
}

const clock = (t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")}`; };
/** [what it is, the text] that only the fixture scenario puts on a page. */
const needles = [
  ...fx.alerts.flatMap((a) => [["alert title", a.title], ["alert text", a.body], ...(a.impact ? [["alert impact", a.impact]] : []), ["alert id", `"${a.id}"`]]),
  // Connection times as data (minified or JSON) and, where there are several, as the card prints them.
  ...Object.values(fx.connections).flat().flatMap((c) => (c.directions ?? []).flatMap((d) => [
    ["connection times", `times:${JSON.stringify(d.times)}`],
    ["connection times", `"times":${JSON.stringify(d.times)}`],
    ...(d.times.length > 1 ? [["connection times", d.times.map(clock).join(" · ")]] : []),
  ])),
  ["facilities", "All working"],
  ["the scenario's moment", "October 22"],
  ["the scenario's moment", "2026-10-22T17:57"],
];
/** Patterns in the rendered HTML: tracks and delays never come from the schedule. */
const htmlPatterns = [
  ["track", /\bTrk\s*\d/],
  ["track", /track soon/i],
  ["delay", /\b\d+ min late\b/],
  ["illustrative label", /\[ILLUSTRATIVE\]/],
  ["alerts count", /<a href="\/alerts"[^>]*>(?:(?!<\/a>)[\s\S])*?class="[^"]*_badge_/],
];
/** In the data files: no value labelled illustrative. */
const dataPatterns = [["illustrative provenance", /"provenance":\s*"illustrative"/]];

const found = [];
for (const f of files) {
  const text = readFileSync(f, "utf8");
  const rel = relative(dist, f);
  for (const [what, s] of needles) if (text.includes(s)) found.push(`${rel}: ${what}: ${JSON.stringify(s.slice(0, 60))}`);
  if (f.endsWith(".html")) {
    // Script bodies are code, not page text; the page text is what a rider reads.
    const page = text.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<template[\s\S]*?<\/template>/g, "").replace(/<astro-island[^>]*props="[^"]*"/g, "<astro-island");
    for (const [what, re] of htmlPatterns) { const m = page.match(re); if (m) found.push(`${rel}: ${what}: ${JSON.stringify(m[0])}`); }
  }
  if (f.endsWith(".json")) for (const [what, re] of dataPatterns) if (re.test(text)) found.push(`${rel}: ${what}`);
}

if (found.length) {
  console.error(`honest: ${found.length} illustrative value(s) in a production build (${dist}/):`);
  for (const line of found.slice(0, 40)) console.error(`  ${line}`);
  if (found.length > 40) console.error(`  … and ${found.length - 40} more`);
  process.exit(1);
}
console.log(`honest: ${files.length} files in ${dist}/ (${html.length} pages), no fixture alerts, alert counts, tracks, delays, connection times or moment.`);
