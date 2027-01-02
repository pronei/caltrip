// Where the map tools read and write, and the corridor every one of them is cut to.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REGIONS, regionById } from "../../../packages/data/src/core/registry.ts";

export const TOOLS = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = resolve(TOOLS, "../..");
export const CACHE = resolve(TOOLS, ".cache");
export const WEB = resolve(REPO, "apps/web");
export const PUBLIC_MAP = resolve(WEB, "public/map");
export const MAP_DATA = resolve(WEB, "src/map/data");
export const DATA_GENERATED = resolve(REPO, "packages/data/generated");

/** The corridor from docs/map.md: lon −122.60…−121.45, lat 36.95…37.85 (west, south, east, north). */
export const BBOX = [-122.6, 36.95, -121.45, 37.85];

/** The Bay: every system a Caltrain rider can change to, and the hosted tiles. lon −123.1…−121.2, lat 36.9…38.3. */
export const BAY_BBOX = regionById("bay").bbox;

/** Budgets from docs/map.md. */
export const DEV_TILES_MAX_BYTES = 2 * 1024 * 1024;
export const HOSTED_TILES_MAX_BYTES = 40 * 1024 * 1024;

/**
 * What `build-tiles` and `build-places` make for a region, and where it goes. Every region but the Bay is named by its
 * id: its hosted archive is `<id>.pmtiles`, beside the Bay's on R2, which is where the site looks for it
 * (apps/web/src/lib/region.ts › regionTiles). The Bay's files keep the names and the boxes they had before there were
 * regions: its places stay on the corridor.
 * `raw` names an extract's file in the cache; `own()` is the stations the region's list already has, which are no places.
 */
export function regionFiles(id = "bay") {
  const region = regionById(id);
  if (!region?.built.length) throw new Error(`--region=${id}: expected one of ${REGIONS.filter((r) => r.built.length).map((r) => r.id).join(", ")} (packages/data/src/core/registry.ts)`);
  const json = (file) => JSON.parse(readFileSync(resolve(DATA_GENERATED, file), "utf8"));
  const raw = (tag) => (build, zooms) => `protomaps-${build}${tag}-z${zooms}.pmtiles`;
  if (id === "bay") {
    return {
      id, said: "the Bay Area", title: "Caltrip Bay",
      tiles: { box: BAY_BBOX, raw: raw("-bay"), dev: resolve(PUBLIC_MAP, "dev.pmtiles"), hosted: resolve(TOOLS, "dist/caltrain-corridor.pmtiles") },
      places: { box: BBOX, raw: raw(""), file: resolve(WEB, "public/places/places.json"), ownName: /caltrain/i, own: () => json("caltrain.json").stations },
    };
  }
  return {
    id, said: region.name, title: `Caltrip ${region.name}`,
    tiles: { box: region.bbox, raw: raw(`-${id}`), dev: resolve(PUBLIC_MAP, `dev-${id}.pmtiles`), hosted: resolve(TOOLS, `dist/${id}.pmtiles`) },
    places: { box: region.bbox, raw: raw(`-${id}`), file: resolve(WEB, `public/${id}/places/places.json`), ownName: null, own: () => json(`${id}/network.json`).systems.flatMap((s) => s.stations) },
  };
}

/** The value of `--name=value` or `--name value` on the command line. Named without one is refused, so a region is never silently the Bay. */
export function arg(name, argv = process.argv) {
  const i = argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  const value = argv[i].includes("=") ? argv[i].slice(name.length + 3) : argv[i + 1];
  if (!value || value.startsWith("--")) throw new Error(`--${name} needs a value: --${name}=…`);
  return value;
}

/** Glyph stacks the style uses (apps/web/src/map/style.ts). */
export const FONT_STACKS = ["Archivo-SemiBold", "Archivo-Bold"];
