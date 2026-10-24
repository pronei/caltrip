// Where the map tools read and write, and the corridor every one of them is cut to.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TOOLS = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = resolve(TOOLS, "../..");
export const CACHE = resolve(TOOLS, ".cache");
export const WEB = resolve(REPO, "apps/web");
export const PUBLIC_MAP = resolve(WEB, "public/map");
export const MAP_DATA = resolve(WEB, "src/map/data");

/** The corridor from docs/map.md: lon −122.60…−121.45, lat 36.95…37.85 (west, south, east, north). */
export const BBOX = [-122.6, 36.95, -121.45, 37.85];

/** Budgets from docs/map.md. */
export const DEV_TILES_MAX_BYTES = 2 * 1024 * 1024;
export const HOSTED_TILES_MAX_BYTES = 40 * 1024 * 1024;

/** Glyph stacks the style uses (apps/web/src/map/style.ts). */
export const FONT_STACKS = ["Archivo-SemiBold", "Archivo-Bold"];
