#!/usr/bin/env node
// Reads one registered system's GTFS feed and prints what the reader found in it. Writes nothing.
// The reader takes one agency's feed, so a system that comes out of 511's regional download needs --zip.
//   pnpm --filter @caltrip/data system -- --system trolley                  # download the system's source
//   pnpm --filter @caltrip/data system -- --system trolley --zip feed.zip   # read a zip already on disk
// Downloading a 511 source needs TRANSIT_511_API_KEY in the environment or in apps/web/.env, and costs one request of the 60/hour quota.
import { readFileSync } from "node:fs";
import { readSystem } from "../src/core/read.ts";
import { BUILT_SYSTEMS, PLANNED_SYSTEMS, systemEntry } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
import { summarize } from "../src/core/summary.ts";
import { fetchFeed, fetchProblem, unzipFeed } from "./fetch.mjs";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const id = arg("system");
const entry = id && systemEntry(id);
const source = id && sourceOf(id);
if (!entry || !source) {
  const ids = [...BUILT_SYSTEMS, ...PLANNED_SYSTEMS].map((s) => s.id).join(", ");
  fail(`${id ? `Unknown system ${id}.` : "Name a system with --system <id>."} Known systems: ${ids}.`);
}

const zipPath = arg("zip");
// A forgotten path, or one given with "=", must not turn into a download.
if (process.argv.some((a) => a.startsWith("--zip="))) fail("--zip takes a space, not =: --zip <path>.");
if (!zipPath && process.argv.includes("--zip")) fail("--zip needs a path.");

// A 511 download that isn't named for one of the system's own agencies is the regional one, with many agencies in it; the reader takes one.
const { kind, feed, operators } = source.source;
if (!zipPath && kind === "511" && !operators.includes(feed)) {
  fail(`${id} is read from the regional download (${feed}) by the network builder. --zip <path> reads a single-agency zip instead.`);
}

let zip;
if (zipPath) {
  zip = new Uint8Array(readFileSync(zipPath));
} else {
  const label = `${entry.name} feed`;
  try {
    zip = await fetchFeed(source.source, label);
  } catch (e) {
    // The message only: nothing here may print the address, which can carry the key.
    fail(`${fetchProblem(e, label)}.`);
  }
}

for (const line of summarize(readSystem(unzipFeed(zip), entry, source))) console.log(line);
