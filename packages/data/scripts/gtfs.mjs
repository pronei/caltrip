#!/usr/bin/env node
// Downloads the Caltrain GTFS from 511 and writes generated/caltrain.json.
// Needs TRANSIT_511_API_KEY in the environment or in apps/web/.env. Costs one request of the 60/hour quota.
//   pnpm --filter @caltrip/data gtfs                  # fetch from 511
//   pnpm --filter @caltrip/data gtfs -- --zip feed.zip  # parse a zip already on disk
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { sourceOf } from "../src/core/sources.ts";
import { parseGtfs } from "../src/gtfs/parse.ts";
import { fetchFeed } from "./fetch.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const { system: name, source } = sourceOf("caltrain");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

/** One station, train, calendar or shape per line, so a new feed reads as a reviewable diff. */
function stringify(data) {
  const j = JSON.stringify;
  const lines = Object.entries(data).map(([key, value]) => {
    if (Array.isArray(value)) return `${j(key)}: [\n${value.map((v) => `  ${j(v)}`).join(",\n")}\n]`;
    if (value && typeof value === "object" && Object.values(value).some((v) => v && typeof v === "object")) {
      return `${j(key)}: {\n${Object.entries(value).map(([k, v]) => `  ${j(k)}: ${j(v)}`).join(",\n")}\n}`;
    }
    return `${j(key)}: ${j(value)}`;
  });
  return `{\n${lines.join(",\n")}\n}\n`;
}

const operator = (arg("operator") ?? "CT").toUpperCase();
if (!source.operators.includes(operator)) {
  console.error(`Only ${source.operators.join(", ")} is parsed so far; got ${operator}.`);
  process.exit(1);
}

let zip;
const zipPath = arg("zip");
if (zipPath) {
  zip = new Uint8Array(readFileSync(zipPath));
} else {
  try {
    zip = await fetchFeed(source, `511 datafeeds ${operator}`);
  } catch (e) {
    // The message only: nothing here may print the address, which carries the key.
    console.error(`${e.message.replace(/\.$/, "")}. generated/${name}.json was left as it is.`);
    process.exit(1);
  }
}

const files = Object.fromEntries(Object.entries(unzipSync(zip)).map(([file, bytes]) => [file.split("/").pop(), strFromU8(bytes)]));
const data = parseGtfs(files, { operator, fetchedAt: new Date().toISOString() });
const out = resolve(root, `generated/${name}.json`);
writeFileSync(out, stringify(data));
const size = (readFileSync(out).length / 1024).toFixed(0);
console.log(
  `${name}.json: feed ${data.feed.version} (${data.feed.start}–${data.feed.end}), ${data.stations.length} stations, ${data.trains.length} trains, ${Object.keys(data.shapes).length} shapes, ${size} KB`,
);
