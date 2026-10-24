#!/usr/bin/env node
// Downloads the Caltrain GTFS from 511 and writes generated/caltrain.json.
// Needs TRANSIT_511_API_KEY in the environment or in apps/web/.env. Costs one request of the 60/hour quota.
//   pnpm --filter @caltrip/data gtfs                  # fetch from 511
//   pnpm --filter @caltrip/data gtfs -- --zip feed.zip  # parse a zip already on disk
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { parseGtfs } from "../src/gtfs/parse.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const OPERATORS = { CT: "caltrain" };

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function apiKey() {
  if (process.env.TRANSIT_511_API_KEY) return process.env.TRANSIT_511_API_KEY;
  const envFile = resolve(root, "../../apps/web/.env");
  if (!existsSync(envFile)) return undefined;
  const line = readFileSync(envFile, "utf8").split("\n").find((l) => /^\s*TRANSIT_511_API_KEY\s*=/.test(l));
  const value = line?.split("=").slice(1).join("=").replace(/#.*$/, "").trim().replace(/^["']|["']$/g, "");
  return value || undefined;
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
const name = OPERATORS[operator];
if (!name) {
  console.error(`Only ${Object.keys(OPERATORS).join(", ")} is parsed so far; got ${operator}.`);
  process.exit(1);
}

let zip;
const zipPath = arg("zip");
if (zipPath) {
  zip = new Uint8Array(readFileSync(zipPath));
} else {
  const key = apiKey();
  if (!key) {
    console.error("TRANSIT_511_API_KEY is not set (env or apps/web/.env). generated/caltrain.json was left as it is.");
    process.exit(1);
  }
  const url = new URL("https://api.511.org/transit/datafeeds");
  url.searchParams.set("api_key", key);
  url.searchParams.set("operator_id", operator);
  const res = await fetch(url);
  if (!res.ok) {
    // Never print the URL: it carries the key.
    console.error(`511 datafeeds answered ${res.status} ${res.statusText} for operator ${operator}.`);
    process.exit(1);
  }
  zip = new Uint8Array(await res.arrayBuffer());
}

const files = Object.fromEntries(Object.entries(unzipSync(zip)).map(([file, bytes]) => [file.split("/").pop(), strFromU8(bytes)]));
const data = parseGtfs(files, { operator, fetchedAt: new Date().toISOString() });
const out = resolve(root, `generated/${name}.json`);
writeFileSync(out, stringify(data));
const size = (readFileSync(out).length / 1024).toFixed(0);
console.log(
  `${name}.json: feed ${data.feed.version} (${data.feed.start}–${data.feed.end}), ${data.stations.length} stations, ${data.trains.length} trains, ${Object.keys(data.shapes).length} shapes, ${size} KB`,
);
