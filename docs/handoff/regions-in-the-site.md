# Handoff — `regions-in-the-site` thread (WP40, #306)

## Shipped
- `apps/web/src/lib/region.ts`: a region as one object, from the registry and one row of settings. `listed` for Sacramento is the one value the owner flips. `lib/region-network.ts` reads the region's files at build time; `lib/feed-dates.ts` words the feed's dates.
- `/sac/`: Sacramento's home, from `pages/[region]/[...system].astro` over `components/SystemPage.astro`, which the Bay's `/systems/<id>/` pages now use too.
- `components/RegionSwitch.astro`, `RegionLinks.astro`, `RegionStore.astro`; `SystemBar`, `SystemStore`, `SiteHeader`, `SiteFooter` and `layouts/Base.astro` take the region from the address.
- `SystemId` includes `sacrt`, with its row in every table keyed by system. `SYSTEMS` is still the Bay's six.
- Kit: `--ct-system-sacrt`, the system key, the tram and the tile.
- `pages/sw.js.ts`, `scripts/script-size.mjs` and `scripts/qa-browser.mjs` follow a region's prefix.
- `pnpm build:listed` (part of `build:e2e`): the site with Sacramento listed, in `apps/web/dist-listed/`.
- Spec: `docs/screens/systems.md`. Tests: `e2e/regions.spec.ts`, `lib/region.test.ts`, `lib/system.test.ts`, `test/sw-regions.test.ts`.

## Pictures
| state | pictures |
| --- | --- |
| `/sac/` as it ships | [390 light](regions-in-the-site/sac-390-light.png), [dark](regions-in-the-site/sac-390-dark.png), [1440 light](regions-in-the-site/sac-1440-light.png), [dark](regions-in-the-site/sac-1440-dark.png) |
| listed: the switch | [light](regions-in-the-site/listed-switch-1440-light.png), [dark](regions-in-the-site/listed-switch-1440-dark.png) |
| listed: the sheet | [light](regions-in-the-site/listed-sheet-390-light.png), [dark](regions-in-the-site/listed-sheet-390-dark.png) |
| listed: the label | [390](regions-in-the-site/listed-label-390-light.png) |

## The Bay, before and after
- HTML of all 652 pages is the same once hashed names and Preact's island counters are set aside. No data file differs; no page loads another stylesheet.
- 15 routes at both sizes, both themes, with and without script, at a fixed time: 120 pictures, the same pixel for pixel but for `/map/`, whose canvas also differs between two runs of the old build. One of Plan's without script differed in the first run and matched in the second.
- First script, gzip KB, build with the live URL (limit 45, maps 90):

| | before | after | listed |
| --- | --- | --- | --- |
| `/` | 43.6 | 43.8 | 44.0 |
| `/sac/` | | 1.6 | 16.0 |
| `/systems/<id>/` | 22.6 | 22.7 | 22.9 |
| `/map/` | 72.7 | 72.8 | |
| `/map/lines/` | 64.5 | 64.6 | |

## Calls made
- **Links to what isn't built yet.** The brief gives Sacramento three tabs and links to its Stations and map, so `/sac/stations/` is a 404 until WP41 and `/sac/map/` until WP45. The region is unlisted for that whole time.
- **The label isn't on the map.** The map has no site header and no Caltrip mark to stand beside. WP45 gives the map its region and can place one.
- **The label and the switch wait for a second listed region,** so the Bay's pages are today's.
- **The switch's styles and script are inline, in the page that has it.** In Now's own CSS they pushed it past Astro's 4 KB inline limit, which cost `/` a blocking stylesheet.
- **55 stations counts Employee Platform Station,** as the briefs do; the question on #305 is unanswered.
- **Outside the brief's list:** `components/SiteFooter.astro` (it said "not affiliated with Caltrain" on a SacRT page), `styles/app.css` (the label), `islands/SystemSheetOpen.tsx` (the sheet's title and links).

## Rough edges
- `baymap/server.ts` › `changesOf` and the empty tables in `baymap/` are built from `SYSTEMS`, so they have no Sacramento row. Nothing reads them for it before WP45.
- `lib/stationsList.ts` orders by `SYSTEMS`; WP41 gives it the region's order.
