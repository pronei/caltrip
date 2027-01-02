// GTFS from 511 or an agency's own address: feed downloads (cached per day) and streamed tables.
// The 511 key comes from TRANSIT_511_API_KEY in the environment or apps/web/.env, and is never printed.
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
 * Path to a source's GTFS zip (packages/data/src/core/sources.ts). A string is a 511 download by its id: CT Caltrain,
 * RG the regional bundle, …. `name` is the cached file's stem; it defaults to the 511 id, and a url source needs one.
 * `--gtfs-<name>=<path>` on the command line (lower case) uses a local file instead; `--refresh` downloads again.
 */
export async function feed(source, name, { cacheDir = CACHE } = {}) {
  if (typeof source === "string") source = { kind: "511", feed: source };
  const from511 = source.kind === "511";
  name ??= from511 ? source.feed : undefined;
  if (!name) throw new Error("feed: a url source needs a name");
  const flag = `--gtfs-${name.toLowerCase()}=`;
  const local = process.argv.find((a) => a.startsWith(flag));
  if (local) return local.slice(flag.length);
  const day = new Date().toISOString().slice(0, 10);
  const file = join(cacheDir, "gtfs", `${name}-${day}.zip`);
  if (existsSync(file) && !process.argv.includes("--refresh")) return file;
  console.log(from511 ? `Downloading the ${source.feed} GTFS feed from 511` : `Downloading ${name}'s own GTFS feed`);
  const label = from511 ? `511 datafeeds ${source.feed}` : `${name}'s GTFS`;
  const res = await fetch(from511 ? `https://api.511.org/transit/datafeeds?api_key=${encodeURIComponent(apiKey())}&operator_id=${source.feed}` : source.url);
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error(`${label}: the response is not a zip archive`);
  mkdirSync(join(cacheDir, "gtfs"), { recursive: true });
  writeFileSync(`${file}.part`, buf);
  renameSync(`${file}.part`, file);
  return file;
}

/** BART's own GTFS: public, no key, about 1 MB. Its stops.txt carries each platform's own id beside the regional one (#189). */
export const BART_GTFS_URL = "https://www.bart.gov/dev/schedules/google_transit.zip";

/** Path to BART's own GTFS zip. A failed download stops the build rather than leave BART's stations without their own ids. */
export const bartFeed = () => feed({ kind: "url", url: BART_GTFS_URL }, "BART");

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

/** A feed's service range ["YYYYMMDD", "YYYYMMDD"]: feed_info.txt's dates, else the span of calendar.txt and calendar_dates.txt. */
export async function feedRange(zip) {
  if (zip.has("feed_info.txt")) {
    for await (const r of rows(zip, "feed_info.txt")) if (r.feed_start_date && r.feed_end_date) return [r.feed_start_date, r.feed_end_date];
  }
  let lo = "99999999", hi = "00000000";
  if (zip.has("calendar.txt")) for await (const c of rows(zip, "calendar.txt")) (lo = c.start_date < lo ? c.start_date : lo), (hi = c.end_date > hi ? c.end_date : hi);
  if (zip.has("calendar_dates.txt")) for await (const c of rows(zip, "calendar_dates.txt")) (lo = c.date < lo ? c.date : lo), (hi = c.date > hi ? c.date : hi);
  if (lo > hi) throw new Error("the feed has no feed_info.txt dates and no calendar to take its range from");
  return [lo, hi];
}

const ymd = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");
const day = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));

/**
 * The service dates a build reads ("YYYYMMDD"): the first Wednesday, Saturday and Sunday on or after `from` (a Date;
 * its UTC calendar day) inside the feed's range. Past the range's end, the last ones inside it.
 */
export async function serviceDates(zip, from) {
  const [start, end] = await feedRange(zip);
  const first = ymd(from) < start ? day(start) : day(ymd(from));
  const pick = (weekday) => {
    const d = new Date(first);
    d.setUTCDate(d.getUTCDate() + ((weekday - d.getUTCDay() + 7) % 7));
    if (ymd(d) <= end) return ymd(d);
    const last = day(end);
    last.setUTCDate(last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7));
    return ymd(last);
  };
  return { weekday: pick(3), saturday: pick(6), sunday: pick(0) };
}
