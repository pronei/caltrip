# Map tools

Builds the live map's static assets (docs/map.md). None of this runs in `pnpm build`: the outputs are committed, and `pnpm check` verifies them (`check-assets.mjs`, no network).

| command | writes | needs |
| --- | --- | --- |
| `pnpm --filter @caltrip/map-tools tiles:dev` | `apps/web/public/map/dev.pmtiles`: z7–10, committed, ≤ 2 MB (now about 0.4 MB) | network |
| `pnpm --filter @caltrip/map-tools tiles` | `tools/map/dist/caltrain-corridor.pmtiles`: z7–14 for Cloudflare R2, ≤ 40 MB (now about 4.4 MB) | network |
| `pnpm --filter @caltrip/map-tools glyphs` | `apps/web/public/map/fonts/<stack>/<range>.pbf` and the font's `OFL.txt` | network |
| `pnpm --filter @caltrip/map-tools corridor` | `apps/web/src/map/data/corridor.json` (stations, line) and `schedule.json` (the fixture day's trips) | `TRANSIT_511_API_KEY` |
| `pnpm --filter @caltrip/map-tools connections` | `apps/web/src/map/data/connections.json` and `apps/web/public/map/connections/<station>.json` | `TRANSIT_511_API_KEY`; run `corridor` first |
| `pnpm --filter @caltrip/map-tools check` | nothing: checks the committed assets against the budgets | nothing |

Downloads are cached in `tools/map/.cache/` (ignored). The 511 key is read from the environment or `apps/web/.env` and never printed; `--gtfs-ct=<zip>` / `--gtfs-rg=<zip>` use local feeds instead, and `--refresh` downloads again.

## Tiles

`build-tiles.mjs` runs `pmtiles extract` against the newest Protomaps daily build (or `--build=YYYYMMDD`) for the corridor, lon −122.60…−121.45, lat 36.95…37.85, then cuts every tile down to what the style draws: water, highways and major roads, with only `kind`, `kind_detail` and `min_zoom` kept. The raw extract is 2.3 MB at z7–10 and 53 MB at z7–14; the cut archives are 0.4 MB and 4.4 MB. It uses `pmtiles` from your PATH, or downloads go-pmtiles 1.31.2 and checks it against the SHA-256 pinned in `lib/pmtiles-cli.mjs`.

Production tiles go to R2, and `PMTILES_URL` in `apps/web/.env` (Project settings → Environment files) points the app at them:

```sh
pnpm --filter @caltrip/map-tools tiles
npx wrangler r2 object put <bucket>/caltrain-corridor.pmtiles --file tools/map/dist/caltrain-corridor.pmtiles --content-type application/octet-stream
```

The bucket needs CORS allowing `GET` and `HEAD` with the `Range` header from the site's origin. PMTiles reads byte ranges, so no tile server is involved.

## Glyphs

`build-glyphs.mjs` renders Archivo SemiBold (station names) and Archivo Bold (connection labels) as MapLibre SDF glyphs with fontnik, from the static TTFs in the upstream repository (Omnibus-Type/Archivo) at a pinned commit, checked by SHA-256. Every 256-codepoint range the font covers is written; the stacks are named in `apps/web/src/map/style.ts`.

## Corridor, timetable and connections

`build-corridor.mjs` reads the Caltrain GTFS from 511 (operator `CT`). The line is the longest southbound San Francisco shape stitched to the South County shape, so it reaches Gilroy. The stations are the 30 with scheduled service (Stanford, event-only, is left out), each with its fare zone, whether Express trains stop, the days it is served, and its distance along the line. `schedule.json` holds every trip on the fixture day (Thursday 2026-10-22): the map replays it to estimate where trains are, and the Station tier lists departures from it.

`build-connections.mjs` reads the regional GTFS (operator `RG`, every Bay Area agency). A route connects at a station when it stops within 350 m of it on the fixture day. The cards group routes by agency and mode; the per-station GeoJSON holds every rail and light rail route and the six busiest bus routes, one shape each, clipped to 4 km around the station. Santa Cruz METRO (Highway 17 Express) is not in 511's feeds, so it has a card at San Jose Diridon from the fixture but no line.

These stand in for `@caltrip/data` until it merges; then the corridor tool can read `packages/data/generated/caltrain.json` instead of the zip.

## Sources and licences

- Basemap: © OpenStreetMap contributors (ODbL), via the Protomaps basemap. The attribution shows on the map at all times.
- Glyphs: Archivo, SIL Open Font License 1.1; the licence is copied next to the glyphs.
- Line, stations, timetables, connections: 511 SF Bay open data (GTFS), as published by each agency.
