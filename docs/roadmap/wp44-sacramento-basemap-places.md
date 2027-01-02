# WP44 Sacramento's basemap and place search

Labels: `map`, `infra`, `screen`. Branch: `thread/sacramento-basemap-places` from `main`. Agent: Claude Opus 5.6 at medium (owner, 2027-01-02). Issue: #310.

You are one thread making the basemap and the gazetteer per region: the tile and place builders take a region, the `tiles` workflow takes one, Sacramento gets a committed dev archive and its places files, and Sacramento's Stations gains place search and "Near me". Read `CLAUDE.md` (Runtime and commands), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › The map in a region (Basemap), Stations in a region and Addresses, and [`tools/map/README.md`](../../tools/map/README.md).

**Depends on:** WP41 merged (Sacramento's Stations, where the search appears). WP42 runs beside you and doesn't touch your files. WP45 (the map) starts after you and needs your dev archive.

**Know before you start:**

- `tools/map/build-tiles.mjs` cuts z7 to 14 for `BAY_BBOX` from the Protomaps daily build into `caltrain-corridor.pmtiles` (at most 40 MB, on R2) and a z7 to 10 dev file `apps/web/public/map/dev.pmtiles` (at most 2 MB). `build-places.mjs` cuts places to the corridor `BBOX`. Both take the box from `tools/map/lib/paths.mjs`.
- `.github/workflows/tiles.yml` is `workflow_dispatch` with a dry run on pull requests. It uses the secrets `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `CLOUDFLARE_ACCOUNT_ID` and the variables `R2_BUCKET` and `R2_PUBLIC_URL`. The app reads `PMTILES_URL`. Add no secret and no variable.
- The Pages Preview environment has no `PMTILES_URL`, so previews and `pnpm build:e2e` draw the dev archive.
- Place search today reads `/places/places.json` and `/places/stops.json` (`lib/places.ts`), returns results only for Caltrain, BART and VTA, and `packages/data/src/places/near.ts` fixes "the others" to BART and VTA.
- Sacramento's box in the registry is a starting value: `[-121.65, 38.4, -121.05, 38.75]`, about a twelfth of the Bay's area.
- Neither builder needs the 511 key for Sacramento. Don't read `apps/web/.env`.

## What to build

1. **The builders by region:** `build-tiles` and `build-places` take `--region`; with none they do exactly what they do today.
2. **Sacramento's files:** a committed dev archive under 2 MB, and its places and stops files served under `/sac/places/`. Check the box against SacRT's stops and widen it in the registry if any is within 2 km of an edge.
3. **The workflow by region:** `tiles` takes a region input; a region's archive goes beside the Bay's on R2 under its own name, and the Bay's name doesn't change. The site finds a region's archive from `PMTILES_URL` by name.
4. **Search on Sacramento's Stations:** the region object names its gazetteer; place search and "Near me" work on `/sac/stations/` against Sacramento's stations. "Near me" outside every region names the regions Caltrip covers and says none is near.
5. **The service worker** keeps a region's places files as it keeps the Bay's.
6. **Docs, `pnpm verify`.**

## Rules that hold

- The Bay's archive, dev file, places files and `places/stops.json` are byte-identical when the builders run without a region.
- Location is asked for only on a tap.
- No test of a region's id in the search; it reads the region's stations and systems.
- `/stations/` and `/sac/stations/` stay under 45 KB gzip first script; the gazetteer is fetched, never bundled.
- Never print a value of a secret or variable.

## You own

- `tools/map/{build-tiles,build-places,check-assets}.mjs`, `tools/map/lib/paths.mjs`, their tests, `tools/map/README.md`
- `.github/workflows/tiles.yml`
- `apps/web/public/map/` (Sacramento's dev archive), `apps/web/public/sac/places/**`
- `apps/web/src/lib/places.ts`, `stations/Places.tsx`, `packages/data/src/places/near.ts`, and their tests; the place-search lines of `pages/sw.js.ts`
- `docs/handoff/sacramento-basemap-places.md`, your row in `docs/roadmap.md`

Not yours: `tools/map/build-network.mjs` and the Bay's network; `apps/web/src/baymap/**`; `pages/stations/[id].astro`.

## Done when

- [ ] `pnpm verify` green; `pnpm qa:browser --routes /stations/,/sac/stations/` green.
- [ ] The workflow's dry run on the PR passes for the Bay and for Sacramento.
- [ ] Sacramento's dev archive is under 2 MB and its hosted archive's size is in the PR.
- [ ] A browser test: on `/sac/stations/`, a place in Sacramento finds its nearest stations; a place in San Francisco finds none and says which regions are covered.
- [ ] The Bay's place-search tests pass untouched.
- [ ] The PR says what the owner runs after merging: `tiles` for Sacramento, once.

PR titled "Map tools: tiles and place search by region, and Sacramento's".
