// Downloads the GTFS zip of a source from src/core/sources.ts, and turns a zip into its files' text.
// A 511 source needs TRANSIT_511_API_KEY in the environment or in apps/web/.env, and costs one request of the 60/hour quota.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function apiKey() {
  if (process.env.TRANSIT_511_API_KEY) return process.env.TRANSIT_511_API_KEY;
  const envFile = resolve(root, "../../apps/web/.env");
  if (!existsSync(envFile)) return undefined;
  const line = readFileSync(envFile, "utf8").split("\n").find((l) => /^\s*TRANSIT_511_API_KEY\s*=/.test(l));
  const value = line?.split("=").slice(1).join("=").replace(/#.*$/, "").trim().replace(/^["']|["']$/g, "");
  return value || undefined;
}

function address(source) {
  if (source.kind === "url") return source.url;
  const key = apiKey();
  if (!key) throw new Error("TRANSIT_511_API_KEY is not set (env or apps/web/.env).");
  const url = new URL("https://api.511.org/transit/datafeeds");
  url.searchParams.set("api_key", key);
  url.searchParams.set("operator_id", source.feed);
  return url;
}

/** The source's zip. An error about the answer starts with `label`; none carries the address: a 511 one holds the key. */
export async function fetchFeed(source, label) {
  const res = await fetch(address(source));
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const zip = Buffer.from(await res.arrayBuffer());
  if (zip.length < 4 || zip.readUInt32LE(0) !== 0x04034b50) throw new Error(`${label}: the response is not a zip archive`);
  return new Uint8Array(zip);
}

/** What went wrong in `fetchFeed`, in words that start with `label`: a failed connection's own message names neither the feed nor the reason. */
export function fetchProblem(error, label) {
  const message = error.message.replace(/\.$/, "");
  const code = error.cause?.code;
  return `${message.startsWith(label) ? "" : `${label}: `}${message}${code ? ` (${code})` : ""}`;
}

/** The text of a zip's files by name, whatever folder they are in. */
export function unzipFeed(zip) {
  return Object.fromEntries(Object.entries(unzipSync(zip)).map(([file, bytes]) => [file.split("/").pop(), strFromU8(bytes)]));
}
