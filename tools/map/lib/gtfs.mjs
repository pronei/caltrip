// GTFS from 511: feed downloads (cached per day) and streamed tables.
// The key comes from TRANSIT_511_API_KEY in the environment or apps/web/.env, and is never printed.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE, WEB } from "./paths.mjs";
import { openZip } from "./zip.mjs";

function apiKey() {
  if (process.env.TRANSIT_511_API_KEY) return process.env.TRANSIT_511_API_KEY;
  const env = join(WEB, ".env");
  const line = existsSync(env) && readFileSync(env, "utf8").split("\n").find((l) => l.startsWith("TRANSIT_511_API_KEY="));
  const key = line ? line.slice("TRANSIT_511_API_KEY=".length).replace(/\s+#.*$/, "").trim() : "";
  if (!key) throw new Error("TRANSIT_511_API_KEY is not set (environment or apps/web/.env); pass --gtfs-<operator>=<zip> to use a local feed.");
  return key;
}

/**
 * Path to the GTFS zip for a 511 operator (CT Caltrain, RG the regional bundle, …).
 * `--gtfs-<op>=<path>` on the command line uses a local file instead; `--refresh` downloads again.
 */
export async function feed(operator) {
  const local = process.argv.find((a) => a.startsWith(`--gtfs-${operator.toLowerCase()}=`));
  if (local) return local.split("=")[1];
  const day = new Date().toISOString().slice(0, 10);
  const file = join(CACHE, "gtfs", `${operator}-${day}.zip`);
  if (existsSync(file) && !process.argv.includes("--refresh")) return file;
  console.log(`Downloading the ${operator} GTFS feed from 511`);
  const res = await fetch(`https://api.511.org/transit/datafeeds?api_key=${encodeURIComponent(apiKey())}&operator_id=${operator}`);
  if (!res.ok) throw new Error(`511 datafeeds ${operator}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error(`511 datafeeds ${operator}: the response is not a zip archive`);
  mkdirSync(join(CACHE, "gtfs"), { recursive: true });
  writeFileSync(`${file}.part`, buf);
  renameSync(`${file}.part`, file);
  return file;
}

/** Rows of one GTFS table as objects keyed by the header. Quoted fields may hold commas, quotes and line breaks. */
export async function* rows(zip, table) {
  let header = null;
  let carry = "";
  let pending = ""; // a record whose quoted field spans lines
  const decoder = new TextDecoder();
  const emit = function* (line) {
    if (pending) line = `${pending}\n${line}`;
    if (line.includes('"') && (line.split('"').length - 1) % 2 === 1) {
      pending = line;
      return;
    }
    pending = "";
    if (line === "") return;
    const fields = line.includes('"') ? splitQuoted(line) : line.split(",");
    if (!header) {
      header = fields.map((h) => h.replace(/^﻿/, "").trim());
      return;
    }
    const row = {};
    for (let i = 0; i < header.length; i++) row[header[i]] = fields[i] ?? "";
    yield row;
  };
  for await (const chunk of await zip.stream(table)) {
    const lines = (carry + decoder.decode(chunk, { stream: true })).split("\n");
    carry = lines.pop();
    for (const l of lines) yield* emit(l.endsWith("\r") ? l.slice(0, -1) : l);
  }
  carry += decoder.decode();
  if (carry) yield* emit(carry.endsWith("\r") ? carry.slice(0, -1) : carry);
}

function splitQuoted(line) {
  const out = [];
  let field = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") out.push(field), (field = "");
    else field += c;
  }
  out.push(field);
  return out;
}

/** Every row of a table, collected. */
export async function table(zip, name) {
  const out = [];
  for await (const r of rows(zip, name)) out.push(r);
  return out;
}

export { openZip };

/** Service ids running on a date (YYYYMMDD), from calendar.txt and calendar_dates.txt. */
export async function servicesOn(zip, date) {
  const weekday = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][
    new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8))).getUTCDay()
  ];
  const active = new Set();
  if (zip.has("calendar.txt")) {
    for await (const c of rows(zip, "calendar.txt")) if (c[weekday] === "1" && c.start_date <= date && date <= c.end_date) active.add(c.service_id);
  }
  if (zip.has("calendar_dates.txt")) {
    for await (const c of rows(zip, "calendar_dates.txt")) {
      if (c.date !== date) continue;
      if (c.exception_type === "1") active.add(c.service_id);
      else active.delete(c.service_id);
    }
  }
  return active;
}

/** "17:57:00" (hours may pass 24) → seconds after midnight of the service day. */
export const seconds = (t) => {
  const [h, m, s = "0"] = t.split(":");
  return +h * 3600 + +m * 60 + +s;
};
