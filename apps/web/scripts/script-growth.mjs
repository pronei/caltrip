#!/usr/bin/env node
// Script growth per page between two runs of `script-size.mjs --json`: gzip before, after and the difference.
// Route families (/ride/<n>/, /stations/<id>/, /map/<id>/platforms/) print as one row: the page that grew most
// and how many pages the family has. Exits 1 if any page grew by more than the cap (default 3072 bytes),
// 2 if an input cannot be trusted: unreadable, empty, or missing a page the baseline has (a truncated build).
// A page new in the current file counts its whole size as growth.
// Usage: node scripts/script-growth.mjs <baseline.json> <current.json> [--max 3072]
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const at = args.indexOf("--max");
const max = at === -1 ? 3072 : Number(args[at + 1]);
const files = args.filter((a, i) => !a.startsWith("--") && !(at !== -1 && i === at + 1));

function fail(message) {
  console.error(`script-growth: ${message}`);
  console.error("usage: node scripts/script-growth.mjs <baseline.json> <current.json> [--max 3072]");
  process.exit(2);
}

if (files.length !== 2) fail("give a baseline and a current file, both from `script-size.mjs --json`");
if (!Number.isFinite(max) || max < 0) fail("--max takes a number of bytes");

function load(path) {
  let rows;
  try {
    rows = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    fail(`cannot read ${path}: ${e.message}`);
  }
  if (!Array.isArray(rows) || !rows.every((r) => typeof r?.route === "string" && Number.isFinite(r?.gzip?.total))) {
    fail(`${path} is not script-size.mjs --json output (an array of { route, gzip: { total } })`);
  }
  if (!rows.length) fail(`${path} lists no pages; is the build output empty?`);
  return new Map(rows.map((r) => [r.route, r.gzip.total]));
}

const before = load(files[0]);
const after = load(files[1]);
const missing = [...before.keys()].filter((route) => !after.has(route));
if (missing.length) {
  const shown = missing.slice(0, 10).join(", ") + (missing.length > 10 ? `, and ${missing.length - 10} more` : "");
  fail(`${files[1]} is missing ${missing.length} page(s) the baseline has: ${shown}. Is the build complete?`);
}

// The family of a route: its second segment becomes a placeholder, so /ride/101/ and /ride/523/ share /ride/<n>/.
function family(route) {
  const parts = route.split("/");
  if (parts.length < 4) return route; // "/", "/plan/": a page of its own
  parts[2] = /^\d+$/.test(parts[2]) ? "<n>" : "<id>";
  return parts.join("/");
}

const groups = new Map();
for (const route of new Set([...before.keys(), ...after.keys()])) {
  const b = before.get(route);
  const a = after.get(route);
  const growth = (a ?? 0) - (b ?? 0);
  const key = family(route);
  const g = groups.get(key) ?? { count: 0, worst: null };
  g.count += 1;
  if (!g.worst || growth > g.worst.growth) g.worst = { route, b, a, growth };
  groups.set(key, g);
}

const rows = [...groups].map(([key, g]) => ({ key, ...g })).sort((x, y) => y.worst.growth - x.worst.growth);
const n = (v) => (v === undefined ? "–" : String(v));
const sign = (v) => (v > 0 ? `+${v}` : String(v));
const table = [["route", "pages", "largest growth at", "gzip before", "gzip after", "growth"]];
for (const r of rows) {
  table.push([r.key, String(r.count), r.count > 1 ? r.worst.route : "", n(r.worst.b), n(r.worst.a), sign(r.worst.growth)]);
}
const widths = table[0].map((_, i) => Math.max(...table.map((row) => row[i].length)));
const line = (row) => row.map((c, i) => (i >= 3 ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join("  ");
console.log(line(table[0]));
console.log(widths.map((w) => "-".repeat(w)).join("  "));
for (const row of table.slice(1)) console.log(line(row));

const over = rows.filter((r) => r.worst.growth > max);
const largest = rows[0]?.worst;
if (over.length) {
  console.log(`\nOver the cap of ${max} bytes: ${over.map((r) => `${r.worst.route} (${sign(r.worst.growth)})`).join(", ")}`);
  process.exit(1);
}
console.log(`\nEvery page within ${max} bytes of growth; largest ${largest ? `${sign(largest.growth)} on ${largest.route}` : "none"}.`);
