# Map tools

Builds the live map's static assets (docs/map.md). None of this runs in `pnpm build`: the outputs are committed, and `pnpm check` verifies them (`check-assets.mjs`, no network).

| command | writes | needs |
| --- | --- | --- |
| `pnpm --filter @caltrip/map-tools tiles:dev` | `apps/web/public/map/dev.pmtiles`: the Bay at z7–10, committed, ≤ 2 MB (now 0.55 MB) | network |
| `pnpm --filter @caltrip/map-tools tiles` | `tools/map/dist/caltrain-corridor.pmtiles`: the Bay at z7–14 for Cloudflare R2, ≤ 40 MB (now 8.3 MB) | network |
| the same two with `--region=sac` | `apps/web/public/map/dev-sac.pmtiles` (now 0.14 MB) and `tools/map/dist/sac.pmtiles` (now 0.97 MB), same budgets | network |
| `pnpm --filter @caltrip/map-tools glyphs` | `apps/web/public/map/fonts/<stack>/<range>.pbf` and the font's `OFL.txt` | network |
| `pnpm --filter @caltrip/map-tools corridor` | `apps/web/src/map/data/corridor.json`: the drawn line and each station's place on it | `TRANSIT_511_API_KEY` |
| `pnpm --filter @caltrip/map-tools network` | `packages/data/generated/network.json` (≤ 150 KB gzip), `network-timetables.json` (≤ 60 KB gzip) and `apps/web/public/places/stops.json` (≤ 15 KB gzip); committed by the `network-refresh` workflow | `TRANSIT_511_API_KEY` or `--gtfs-rg=<zip>`, and BART's own public GTFS (no key; `--gtfs-bart=<zip>` for a local copy), whose platform ids go into BART's stations; run `corridor` first |
| `pnpm --filter @caltrip/map-tools connections` | `apps/web/src/map/data/connections.json` and `apps/web/public/map/connections/<station>.json`; committed by the `network-refresh` workflow | `TRANSIT_511_API_KEY` or `--gtfs-rg=<zip>`; run `corridor` first |
| `pnpm --filter @caltrip/map-tools places` | `apps/web/public/places/places.json`: the place gazetteer search on Stations reads, ≤ 150 KB gzip (now about 27 KB). With `--region=sac`, `apps/web/public/sac/places/places.json` (now 6.2 KB) | network (or the cached z7–14 extract and Gazetteer) |
| `pnpm --filter @caltrip/map-tools check` | nothing: checks the committed assets against the budgets | nothing |

Downloads are cached in `tools/map/.cache/` (ignored). The 511 key is read from the environment or `apps/web/.env` and never printed; `--gtfs-ct=<zip>` / `--gtfs-rg=<zip>` use local feeds instead, and `--refresh` downloads again.

## Regions

`build-tiles.mjs` and `build-places.mjs` take `--region=<id>`, any region in `packages/data/src/core/registry.ts` with a system built. Without one they build the Bay's, byte for byte as before regions. `lib/paths.mjs` › `regionFiles` says what each region's files are called and which box they are cut to; the site (`apps/web/src/lib/region.ts` › `regionTiles`) uses the same names, and a unit test there holds the two together.

- **Another region** is named by its id and cut to its box in the registry. Sacramento's box stands as it was: the nearest SacRT stop to an edge is 6 km inside. A test fails if a region's station comes within 2 km of its edge.
- **Its own stations** (here `packages/data/generated/sac/network.json`) are left out of its places as Caltrain's are out of the Bay's. If a refresh of SacRT's schedule adds a station that the gazetteer lists as a place, `check` says so: run `places --region=sac` and commit it.
- **A new region** needs a row in `check-assets.mjs` › `WHOLE` (the fewest places, and arenas it must have) and its id in `tiles.yml`'s two lists; tests say when either is missing.

## Tiles

`build-tiles.mjs` runs `pmtiles extract` against the newest Protomaps daily build (or `--build=YYYYMMDD`) for the Bay (the `bay` region's box in `packages/data/src/core/registry.ts`, re-exported as `BAY_BBOX` from `lib/paths.mjs`), lon −123.1…−121.2, lat 36.9…38.3, then cuts every tile down to what the style draws: water, highways and major roads, with only `kind`, `kind_detail` and `min_zoom` kept. For the Bay (build 20261125) the raw extract is 3.0 MB at z7–10 and about 80 MB at z7–14; the cut archives are 0.55 MB and 8.3 MB, well inside both budgets, so no zoom is cut outside the corridor. The hosted object keeps its name, `caltrain-corridor.pmtiles`, so production's `PMTILES_URL` needs no change. The raw extract is cached as `.cache/protomaps-<build>-bay-z<min>-<max>.pmtiles`; `places` keeps its own corridor extract. It uses `pmtiles` from your PATH, or downloads go-pmtiles 1.31.2 and checks it against the SHA-256 pinned in `lib/pmtiles-cli.mjs`.

### Production tiles on R2

The `tiles` workflow (`.github/workflows/tiles.yml`) builds the z7–14 archive and uploads it; nothing on a devbox needs credentials. Run it from Actions → tiles → Run workflow, choosing the region (the Bay unless you choose; optionally with a Protomaps build date). Run it once for a new region: its archive goes beside the Bay's as `<id>.pmtiles`, and nothing else has to be set. It:

1. runs `tiles` (fails over the 40 MB budget),
2. uploads `caltrain-corridor.pmtiles` (Sacramento: `sac.pmtiles`) to the bucket named by the repository variable `R2_BUCKET`, through R2's S3 API at `https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com` with the secrets `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`,
3. sets the bucket's CORS from `r2-cors.json`: `GET` and `HEAD` from any origin (the tiles are public, read-only and carry no credentials, and previews have a new origin each time), the `Range` header allowed, `Content-Range`, `Content-Length` and `ETag` exposed. It tries the R2 token first, then wrangler with `CLOUDFLARE_API_TOKEN`; setting CORS needs a token with R2 bucket-settings permission (an object read/write token is refused). Without one the run warns, and the policy can be pasted by hand in the Cloudflare dashboard (R2 → the bucket → Settings → CORS policy) as:

   ```json
   [{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["range", "if-match"], "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"], "MaxAgeSeconds": 86400 }]
   ```

4. checks that a ranged request to the public URL (`R2_PUBLIC_URL`) from a browser origin answers `206` with `Access-Control-Allow-Origin`. If Cloudflare's bot protection on the bucket's domain challenges the runner (`cf-mitigated: challenge`), the check can't see the bucket and only warns; check from a browser instead. The map fetches tiles with `fetch()`, which can't answer a challenge, so the domain's security settings should not challenge requests for the archives.

Pull requests that touch the tile tooling get the same build as a dry run for every region, without uploading.

Then point the app at the tiles: in the Cloudflare Pages project, set the plain-text environment variable `PMTILES_URL` to `${R2_PUBLIC_URL}/caltrain-corridor.pmtiles` (the variable's value followed by `/caltrain-corridor.pmtiles`) for both Production and Preview. The deploy workflow reads it at build time. Locally, put the same value in `apps/web/.env`. Without it, the map uses the committed z7–10 dev fixture, which it fetches whole, so it works on hosts that don't serve byte ranges, Cloudflare Pages included.

## Glyphs

`build-glyphs.mjs` renders Archivo SemiBold (station names) and Archivo Bold (connection labels) as MapLibre SDF glyphs with fontnik, from the static TTFs in the upstream repository (Omnibus-Type/Archivo) at a pinned commit, checked by SHA-256. Every 256-codepoint range the font covers is written; the stacks are named in `apps/web/src/baymap/style.ts`.

## Corridor and connections

`build-corridor.mjs` reads the Caltrain GTFS from 511 (operator `CT`). The line is the longest southbound San Francisco shape stitched to the South County shape, so it reaches Gilroy. For each of the 30 stations with scheduled service (Stanford, event-only, is left out) it writes only the point on that line and the distance along it. Names, zones, Express stops, the days served and every train come from `@caltrip/data` (`packages/data/generated/caltrain.json`); `check-assets.mjs` fails if the two disagree on the stations or their order.

`build-connections.mjs` reads the regional GTFS (operator `RG`, every Bay Area agency). A route connects at a station when it stops within 350 m of it at least 4 times on a current weekday or Saturday: the first Wednesday and Saturday on or after the build day inside the feed's range (`serviceDates` in `lib/gtfs.mjs`; `--today=YYYY-MM-DD` fixes the day). Each card carries `days` (`daily`, `weekdays`, `weekends`; routes on different days are different cards), names at most six bus routes and counts the rest in `more`, and the file records both dates. Only BART, ACE, Capitol Corridor, Muni and VTA count as rail: 511 files Commute.org's shuttles under a rail route type. The cards group routes by agency and mode; the per-station GeoJSON holds every rail and light rail route and the six busiest bus routes, one shape each, clipped to 4 km around the station. Santa Cruz METRO (Highway 17 Express) is not in 511's feeds, so it has a card at San Jose Diridon from the fixture but no line.

`connections.json` stays here until `@caltrip/data` covers the regional operators.

## Places

`build-places.mjs` writes the gazetteer that turns "Stanford", "94301" or "SFO" into the nearest stations (docs/data/places.md). There is no geocoder: everything is in one static file, so nothing a rider types leaves the site, and street addresses are not searchable.

- **OpenStreetMap names** come from the `places` and `pois` layers of the raw z7–14 Protomaps extract (the one `tiles` caches as `.cache/protomaps-<build>-z7-14.pmtiles`, before it is cut down; the script extracts it if it isn't there), read at z14. Another region's places share its tiles' extract (`-sac-`). It keeps cities, towns and neighbourhoods, and the points of interest riders ask for: universities and colleges, hospitals, airports (their IATA code becomes an `alt` name), stadiums and arenas (to `min_zoom` 15, so Chase Center, SAP Center and Oakland Arena are in), event venues, museums, attractions, parks the basemap labels by z13, shopping centres and other rail stations. Prominence is Protomaps' `min_zoom` (per-kind limits in `POI_KINDS`). The same name and kind within 2 km is one place; ties are broken in code-unit order, so the machine's locale can't change which twin is kept.
- **What is left out:** depots, yards and rail landuse that Protomaps files as stations (`NOT_A_STATION`; its `railway` kind counts only when the name says Station or Transit Center); school grounds filed as stadiums (running tracks, numbered diamonds, fields, courts, gyms, auditoriums: `NOT_AN_ARENA`); and Caltrain's own stations, matched on name or on being within 400 m of one in `packages/data/generated/caltrain.json`, because the station results already list them. The builder prints what it dropped as Caltrain's own.
- **ZIP codes** are the internal points of the US Census ZCTA Gazetteer (`--zcta=YYYY`, default 2025; the file is `|`-separated from 2025, tab-separated before).

Each entry is `name`, `kind`, `lat`, `lon` (rounded to 5 decimals, about a metre), optional `alt` names and optional `city`: the nearest OSM town or city of 5,000 people or more, which tells duplicates apart and is shown as "near …". Entries sort by kind then name, one per line, so a rebuild diffs by place. `--build=YYYYMMDD` picks the Protomaps build (default: the newest cached extract), `--refresh` downloads the Gazetteer again. `check-assets.mjs` holds the budget, the box, the fields and the order.

## Network

`build-network.mjs` (rules in `lib/network.mjs`, types in `packages/data/src/network/types.ts`, spec in `docs/data/network.md` › Network) reads the regional feed once and writes three files:

- `packages/data/generated/network.json`: the six systems (Caltrain, BART, VTA light rail, Muni Metro J K L M N T, ferries SB and GF, regional rail ACE and Capitol Corridor), each with its lines (the agency's colour, a shape simplified to 15 m, its stops in travel order with metres along it) and stations, and which Caltrain stations connect to which systems. Caltrain's line and stations come from `corridor.json`; the others from the feed. A station connects when another system's station is within 450 m, plus or minus `interchanges.json` (`{ "add": {}, "remove": {} }`, each keyed by a Caltrain station id; empty now).
- `packages/data/generated/network-timetables.json`: every ferry and regional-rail trip on the weekday, Saturday and Sunday read, with its days.
- `apps/web/public/places/stops.json`: BART's and VTA's stations inside the corridor box, in the shape place search reads.

What it leaves out: buses; VTA's `Event-*` services (they run on the regular lines' track); stops where nobody may board or alight (`pickup_type` and `drop_off_type` both 1: yards, pocket tracks); anything outside the Bay box (Capitol Corridor beyond Fairfield). `about.version` is the zip's SHA-256 fingerprint, because 511's regional bundle has no `feed_info.txt` version. `--gtfs-rg=<zip>` uses a local feed; `--out=<dir>` writes elsewhere; `--today=YYYY-MM-DD` fixes the service dates. A rebuild from the same feed on the same day writes the same bytes.

The `network-refresh` workflow (`.github/workflows/network-refresh.yml`, Mondays 13:00 UTC and by hand) runs `network` and `connections` with the `TRANSIT_511_API_KEY` secret (one request: `connections` reads the feed `network` cached), rebuilds from the cache and fails unless the bytes match, runs `pnpm build && pnpm check`, and opens or updates one PR from `data/network-refresh` with lines and stations per system and connections added and removed per station (`network-summary.mjs`). A run that only moves the service dates opens none.

`check-assets.mjs` holds, without network: every budget; Caltrain, BART, VTA and Muni each with at least one line; every line with at least 2 stops in order along it and no further than its length; every stop a station of its system; every BART station with one of BART's own platform ids; no system with more than five pairs of stations under 60 m apart where only one of the two is on a line, the sign that the build stopped joining a stop's two platforms; every coordinate inside the Bay box; interchanges keyed by Caltrain stations; the timetables from the same build; and the Lines diagram layout (`packages/data/diagram/layout.json`, via `packages/data/diagram/check.mjs`).

### When the weekly refresh fails on the diagram layout

Nothing places a new station automatically. When a weekly `network-refresh` run adds, renames or removes a station or line, `check-assets.mjs` fails with each station or line id and the workflow opens its PR as a draft:

1. Branch from `data/network-refresh` (don't push to it: the workflow rewrites it from `main` on every run, which would drop your commit) and run `pnpm --filter @caltrip/map-tools check` to list every missing or removed id.
2. Edit `packages/data/diagram/layout.json` by hand: place any new served station under `stations` (`{ "at": [col, row], "name": "…" }`) and insert its id into its line's `path` (and `bundles`, `joins` or `ties` if it connects to another system); move any unserved station to `omitted` with its reason; remove any retired station or line from `stations`, `omitted`, `joins`, `ties`, `lines` and `bundles`.
3. Re-run `pnpm --filter @caltrip/map-tools check` and `pnpm --filter @caltrip/data check` (and the diagram unit tests in `apps/web`) until green, inspect the rendered diagram at all three sizes in both themes, then commit and open a PR from your branch, so the data and the layout land in one change. The next run finds nothing left to refresh once it is merged; close the workflow's draft then.

Tests: `pnpm --filter @caltrip/map-tools test` builds a small invented regional feed in a temp folder (`test/fixture-zip.mjs`) and runs the builders on it, so they need neither the network nor a key. `pnpm check` runs them with `check-assets.mjs`.

## Sources and licences

- Basemap: © OpenStreetMap contributors (ODbL), via the Protomaps basemap. The attribution shows on the map at all times.
- Places: names © OpenStreetMap contributors (ODbL 1.0), via the Protomaps basemap; ZIP code points from the US Census Bureau Gazetteer Files (public domain). The Stations page credits both under place results.
- Network, timetables and stops: each agency's published schedule (GTFS) via 511's regional feed (511 SF Bay open data).
- Glyphs: Archivo, SIL Open Font License 1.1; the licence is copied next to the glyphs.
- Line, stations, timetables, connections: 511 SF Bay open data (GTFS), as published by each agency.
