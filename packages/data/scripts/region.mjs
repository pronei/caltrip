#!/usr/bin/env node
// Builds a region's files from its agencies' own public feeds: generated/<region>/network.json and timetable.json.
// Needs no key. The Bay isn't built here: 511's feeds are read by gtfs.mjs and tools/map/build-network.mjs.
//   pnpm --filter @caltrip/data region -- --region sac                  # download each system's feed
//   pnpm --filter @caltrip/data region -- --region sac --zip feed.zip   # a zip already on disk, for a region of one system
//   … --out <folder>                                                    # write there instead
// Files whose feed gives the same data are left as they are, so that only a real change is a diff.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { ranks } from "../../../tools/map/lib/network.mjs";
import { readSystem } from "../src/core/read.ts";
import { buildRegion, regionChanges, regionReport, regionText } from "../src/core/region.ts";
import { REGIONS, regionById, systemEntry } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
import { arg, fail, zipArg } from "./args.mjs";
import { fetchFeed, fetchProblem, unzipFeed } from "./fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from511 = (region) => region.built.some((id) => sourceOf(id).source.kind === "511");

const id = arg("region");
const region = id && regionById(id);
if (!region) {
  const ids = REGIONS.filter((r) => r.built.length && !from511(r)).map((r) => r.id).join(", ");
  fail(`${id ? `Unknown region ${id}.` : "Name a region with --region <id>."} Regions with data of their own: ${ids}.`);
}
if (!region.built.length) fail(`${id} has no built system yet: see REGIONS in src/core/registry.ts.`);
if (from511(region)) fail(`${id} is read from 511: \`gtfs\` and tools/map's \`network\` build its files.`);

const zipPath = zipArg();
if (zipPath && region.built.length > 1) fail(`--zip reads one feed, and ${id} has ${region.built.length} systems: ${region.built.join(", ")}.`);

const reads = [];
for (const system of region.built) {
  const entry = systemEntry(system), source = sourceOf(system);
  const label = `${entry.name} feed`;
  let zip, fetchedAt;
  if (zipPath) {
    zip = new Uint8Array(readFileSync(zipPath));
    // The file's own time: the nearest thing a zip on disk has to when it was fetched.
    fetchedAt = statSync(zipPath).mtime.toISOString();
  } else {
    try {
      zip = await fetchFeed(source.source, label);
    } catch (e) {
      fail(`${fetchProblem(e, label)}. ${id}'s files were left as they are.`);
    }
    fetchedAt = new Date().toISOString();
  }
  reads.push({ read: readSystem(unzipFeed(zip), entry, source), url: source.source.url, fetchedAt });
}

let files;
try {
  files = buildRegion(region, reads, ranks);
} catch (e) {
  fail(`${e.message}\n${id}'s files were left as they are.`);
}

const folder = arg("out") ?? join(root, "generated", id);
const paths = { network: join(folder, "network.json"), timetable: join(folder, "timetable.json") };
const before = Object.values(paths).every(existsSync)
  ? Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, JSON.parse(readFileSync(path, "utf8"))]))
  : undefined;
const changes = regionChanges(before, files);

for (const line of regionReport(files)) console.log(line);
if (!changes.length) {
  console.log("nothing changed: the files were left as they are");
} else {
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(regionText(files))) {
    writeFileSync(paths[name], text);
    console.log(`${name}.json: ${(text.length / 1024).toFixed(1)} KB, ${(gzipSync(text, { level: 9 }).length / 1024).toFixed(1)} KB gzip`);
  }
  for (const change of changes) console.log(`changed: ${change}`);
}
