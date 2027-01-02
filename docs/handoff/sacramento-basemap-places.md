# Handoff — `sacramento-basemap-places` thread (WP44, #310)

## Shipped
- `build-tiles.mjs` and `build-places.mjs` take `--region`; `tools/map/lib/paths.mjs` › `regionFiles` names each region's files. With no region the Bay's hosted archive, dev file and places are the same bytes as the old builders make from the same Protomaps build (20270102).
- `apps/web/public/map/dev-sac.pmtiles` (0.14 MB, z7–10) and `apps/web/public/sac/places/places.json` (355 places, 6.2 KB gzip).
- `/sac/places/stops.json`: SacRT's 54 stations riders can board at (`pages/[region]/places/stops.json.ts`).
- `tiles.yml` takes a region. A pull request dry-runs both. Sacramento's hosted archive is 0.97 MB.
- `lib/region.ts` › `regionTiles(region, PMTILES_URL)`: where a region's basemap is. **WP45 is its first user.**
- Place search and "Near me" on `/sac/stations/`, and what "Near me" says outside a region, in the Bay too (`lib/places.ts`, `stations/Places.tsx`).
- Spec: `docs/screens/stations.md` › Places, Near me; `docs/data/places.md`; `tools/map/README.md` › Regions. Tests: `tools/map/test/regions.test.mjs`, `packages/data/test/places-region.test.ts`, `lib/region.test.ts`, `e2e/stations-region.spec.ts`.

## Pictures

| | 390 | 1440 |
| --- | --- | --- |
| a place | [light](sacramento-basemap-places/golden-390-light.png), [dark](sacramento-basemap-places/golden-390-dark.png) | [light](sacramento-basemap-places/golden-1440-light.png) |
| Near me, downtown | [light](sacramento-basemap-places/near-390-light.png) | [dark](sacramento-basemap-places/near-1440-dark.png) |
| Near me, in San Francisco | [light](sacramento-basemap-places/outside-390-light.png) | |
| "San Francisco" typed | [light](sacramento-basemap-places/none-390-light.png) | |

## For WP45
- **Previews do have `PMTILES_URL`.** The brief says they don't; the deploy's comment on #321 says "production tiles (PMTILES_URL)". So on a preview `/sac/map/` will ask R2 for `sac.pmtiles`, which is there only once the owner has run `tiles` for Sacramento. `pnpm build:e2e` draws the dev archive.
- `BayMapPage.astro` still works out the Bay's tiles itself; `regionTiles` gives the same answer for the Bay.

## Deviations from the spec
- **The stops file is made by the build, not committed.** The brief lists it with the places under `public/sac/places/`. From the region's network file it can't fall behind a weekly refresh.

## Rough edges
- The Bay's committed dev file and places are from November's Protomaps builds, which are no longer published; Sacramento's are from 2027-01-02.
- SacRT's stations are left out of its places by distance (400 m), so the Amtrak station at Sacramento Valley is found as the SacRT station and not as a place.
