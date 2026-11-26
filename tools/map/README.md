# Map tools

Builds the live map's static assets (docs/map.md). None of this runs in `pnpm build`: the outputs are committed, and `pnpm check` verifies them (`check-assets.mjs`, no network).

| command | writes | needs |
| --- | --- | --- |
| `pnpm --filter @caltrip/map-tools tiles:dev` | `apps/web/public/map/dev.pmtiles`: z7–10, committed, ≤ 2 MB (now about 0.4 MB) | network |
| `pnpm --filter @caltrip/map-tools tiles` | `tools/map/dist/caltrain-corridor.pmtiles`: z7–14 for Cloudflare R2, ≤ 40 MB (now about 4.4 MB) | network |
| `pnpm --filter @caltrip/map-tools glyphs` | `apps/web/public/map/fonts/<stack>/<range>.pbf` and the font's `OFL.txt` | network |
| `pnpm --filter @caltrip/map-tools corridor` | `apps/web/src/map/data/corridor.json`: the drawn line and each station's place on it | `TRANSIT_511_API_KEY` |
| `pnpm --filter @caltrip/map-tools connections` | `apps/web/src/map/data/connections.json` and `apps/web/public/map/connections/<station>.json` | `TRANSIT_511_API_KEY`; run `corridor` first |
| `pnpm --filter @caltrip/map-tools stops` | `apps/web/public/places/stops.json`: BART and VTA light-rail stations from 511's BA and SC feeds, ≤ 15 KB gzip; committed by the `stops` workflow | `TRANSIT_511_API_KEY` or `--gtfs-ba=<zip> --gtfs-sc=<zip>` |
| `pnpm --filter @caltrip/map-tools places` | `apps/web/public/places/places.json`: the place gazetteer search on Stations reads, ≤ 150 KB gzip (now about 27 KB) | network (or the cached z7–14 extract and Gazetteer) |
| `pnpm --filter @caltrip/map-tools check` | nothing: checks the committed assets against the budgets | nothing |

Downloads are cached in `tools/map/.cache/` (ignored). The 511 key is read from the environment or `apps/web/.env` and never printed; `--gtfs-ct=<zip>` / `--gtfs-rg=<zip>` use local feeds instead, and `--refresh` downloads again.

## Tiles

`build-tiles.mjs` runs `pmtiles extract` against the newest Protomaps daily build (or `--build=YYYYMMDD`) for the corridor, lon −122.60…−121.45, lat 36.95…37.85, then cuts every tile down to what the style draws: water, highways and major roads, with only `kind`, `kind_detail` and `min_zoom` kept. The raw extract is 2.3 MB at z7–10 and 53 MB at z7–14; the cut archives are 0.4 MB and 4.4 MB. It uses `pmtiles` from your PATH, or downloads go-pmtiles 1.31.2 and checks it against the SHA-256 pinned in `lib/pmtiles-cli.mjs`.

### Production tiles on R2

The `tiles` workflow (`.github/workflows/tiles.yml`) builds the z7–14 archive and uploads it; nothing on a devbox needs credentials. Run it from Actions → tiles → Run workflow (optionally with a Protomaps build date). It:

1. runs `tiles` (fails over the 40 MB budget),
2. uploads `caltrain-corridor.pmtiles` to the bucket named by the repository variable `R2_BUCKET`, through R2's S3 API at `https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com` with the secrets `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`,
3. sets the bucket's CORS from `r2-cors.json`: `GET` and `HEAD` from any origin (the tiles are public, read-only and carry no credentials, and previews have a new origin each time), the `Range` header allowed, `Content-Range`, `Content-Length` and `ETag` exposed. It tries the R2 token first, then wrangler with `CLOUDFLARE_API_TOKEN`; setting CORS needs a token with R2 bucket-settings permission (an object read/write token is refused). Without one the run warns, and the policy can be pasted by hand in the Cloudflare dashboard (R2 → the bucket → Settings → CORS policy) as:

   ```json
   [{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["range", "if-match"], "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"], "MaxAgeSeconds": 86400 }]
   ```

4. checks that a ranged request to the public URL (`R2_PUBLIC_URL`) from a browser origin answers `206` with `Access-Control-Allow-Origin`. If Cloudflare's bot protection on the bucket's domain challenges the runner (`cf-mitigated: challenge`), the check can't see the bucket and only warns; check from a browser instead. The map fetches tiles with `fetch()`, which can't answer a challenge, so the domain's security settings should not challenge requests for `/caltrain-corridor.pmtiles`.

Pull requests that touch the tile tooling get the same build as a dry run, without uploading.

Then point the app at the tiles: in the Cloudflare Pages project, set the plain-text environment variable `PMTILES_URL` to `${R2_PUBLIC_URL}/caltrain-corridor.pmtiles` (the variable's value followed by `/caltrain-corridor.pmtiles`) for both Production and Preview. The deploy workflow reads it at build time. Locally, put the same value in `apps/web/.env`. Without it, the map uses the committed z7–10 dev fixture, which it fetches whole, so it works on hosts that don't serve byte ranges, Cloudflare Pages included.

## Glyphs

`build-glyphs.mjs` renders Archivo SemiBold (station names) and Archivo Bold (connection labels) as MapLibre SDF glyphs with fontnik, from the static TTFs in the upstream repository (Omnibus-Type/Archivo) at a pinned commit, checked by SHA-256. Every 256-codepoint range the font covers is written; the stacks are named in `apps/web/src/map/style.ts`.

## Corridor and connections

`build-corridor.mjs` reads the Caltrain GTFS from 511 (operator `CT`). The line is the longest southbound San Francisco shape stitched to the South County shape, so it reaches Gilroy. For each of the 30 stations with scheduled service (Stanford, event-only, is left out) it writes only the point on that line and the distance along it. Names, zones, Express stops, the days served and every train come from `@caltrip/data` (`packages/data/generated/caltrain.json`); `check-assets.mjs` fails if the two disagree on the stations or their order.

`build-connections.mjs` reads the regional GTFS (operator `RG`, every Bay Area agency). A route connects at a station when it stops within 350 m of it on the fixture day. The cards group routes by agency and mode; the per-station GeoJSON holds every rail and light rail route and the six busiest bus routes, one shape each, clipped to 4 km around the station. Santa Cruz METRO (Highway 17 Express) is not in 511's feeds, so it has a card at San Jose Diridon from the fixture but no line.

`connections.json` stays here until `@caltrip/data` covers the regional operators.

## Places

`build-places.mjs` writes the gazetteer that turns "Stanford", "94301" or "SFO" into the nearest stations (docs/data.md › Places). There is no geocoder: everything is in one static file, so nothing a rider types leaves the site, and street addresses are not searchable.

- **OpenStreetMap names** come from the `places` and `pois` layers of the raw z7–14 Protomaps extract (the one `tiles` caches as `.cache/protomaps-<build>-z7-14.pmtiles`, before it is cut down; the script extracts it if it isn't there), read at z14. It keeps cities, towns and neighbourhoods, and the points of interest riders ask for: universities and colleges, hospitals, airports (their IATA code becomes an `alt` name), stadiums and arenas (to `min_zoom` 15, so Chase Center, SAP Center and Oakland Arena are in), event venues, museums, attractions, parks the basemap labels by z13, shopping centres and other rail stations. Prominence is Protomaps' `min_zoom` (per-kind limits in `POI_KINDS`). The same name and kind within 2 km is one place; ties are broken in code-unit order, so the machine's locale can't change which twin is kept.
- **What is left out:** depots, yards and rail landuse that Protomaps files as stations (`NOT_A_STATION`; its `railway` kind counts only when the name says Station or Transit Center); school grounds filed as stadiums (running tracks, numbered diamonds, fields, courts, gyms, auditoriums: `NOT_AN_ARENA`); and Caltrain's own stations, matched on name or on being within 400 m of one in `packages/data/generated/caltrain.json`, because the station results already list them. The builder prints what it dropped as Caltrain's own.
- **ZIP codes** are the internal points of the US Census ZCTA Gazetteer (`--zcta=YYYY`, default 2025; the file is `|`-separated from 2025, tab-separated before).

Each entry is `name`, `kind`, `lat`, `lon` (rounded to 5 decimals, about a metre), optional `alt` names and optional `city`: the nearest OSM town or city of 5,000 people or more, which tells duplicates apart and is shown as "near …". Entries sort by kind then name, one per line, so a rebuild diffs by place. `--build=YYYYMMDD` picks the Protomaps build (default: the newest cached extract), `--refresh` downloads the Gazetteer again. `check-assets.mjs` holds the budget, the box, the fields and the order.

### Stops (BART and VTA light rail)

`build-stops.mjs` writes `apps/web/public/places/stops.json`, the stations search lists next to Caltrain's. It reads the published GTFS of BART (511 operator `BA`) and VTA (`SC`) through `lib/gtfs.mjs`, like the corridor and connections tools: `--gtfs-ba=<zip>` and `--gtfs-sc=<zip>` use local feeds, otherwise it downloads them with `TRANSIT_511_API_KEY` (environment or `apps/web/.env`; two requests of the 60 an hour, never printed). A stop is kept when a rail route's trips stop at it (route types 0, 1, 2 and the extended rail, urban rail and tram ranges; buses are out), as its parent station or, with no parent (VTA light rail), itself; platforms with the same name within 250 m become one stop at their mean position; only stops inside the corridor box stay. Output: `id` (`bart:<stop_id>`), `name`, `agency`, `lat`, `lon`, sorted by agency, name and id, one per line, with each feed's version and dates in `about.sources`. The script fails if a feed has no rail route, no station in the box or no recorded version. Nothing is typed by hand.

The committed file comes from the `stops` workflow (`.github/workflows/stops.yml`, run by hand from Actions): it builds the file with the `TRANSIT_511_API_KEY` Actions secret, runs `check`, and opens or updates a PR from `data/stops-refresh`. A devbox can build it too with its own key, two requests, to try a change. Run it once after the place-search-2 PR merges, and when a BART or VTA station opens. Until the file exists the site lists Caltrain alone, and `check-assets.mjs` says so instead of failing; once it exists the check holds its budget (15 KB gzip), box, sources, order and ids.

Tests: `pnpm --filter @caltrip/map-tools test` builds small invented GTFS zips in a temp folder (`test/fixture-zip.mjs`) and runs the builder on them with `--gtfs-ba`/`--gtfs-sc`, so they need neither the network nor a key. `pnpm check` runs them with `check-assets.mjs`.

## Sources and licences

- Basemap: © OpenStreetMap contributors (ODbL), via the Protomaps basemap. The attribution shows on the map at all times.
- Places: names © OpenStreetMap contributors (ODbL 1.0), via the Protomaps basemap; ZIP code points from the US Census Bureau Gazetteer Files (public domain). The Stations page credits both under place results.
- Stops: BART's and VTA's published schedules (GTFS) via 511 (511 SF Bay open data); the Stations page says so under the cards once the file is loaded.
- Glyphs: Archivo, SIL Open Font License 1.1; the licence is copied next to the glyphs.
- Line, stations, timetables, connections: 511 SF Bay open data (GTFS), as published by each agency.
