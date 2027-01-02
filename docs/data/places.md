# Place search data

Search maps a place to its nearest stations with no geocoder: nothing typed leaves the site, and street addresses aren't resolved. How it looks: [`../screens/stations.md`](../screens/stations.md). How the files are built and what is left out: `tools/map/README.md` › Places. The queries: `packages/data/README.md` › Places.

Each region has its own two files: the Bay's under `/places/`, Sacramento's under `/sac/places/`.

| the Bay's (`apps/web/public/places/`) | what | budget |
| --- | --- | --- |
| `places.json` | the gazetteer: OpenStreetMap names (ODbL) and US Census ZIP points, inside lon −122.60…−121.45, lat 36.95…37.85 | 150 KB gzip |
| `stops.json` | BART's and VTA light rail's stations in that box, from the network build | 15 KB gzip |

| Sacramento's | what | budget |
| --- | --- | --- |
| `/sac/places/places.json` (committed, `apps/web/public/sac/places/`) | the gazetteer, inside the region's own box: 355 places, 6.2 KB gzip | 150 KB gzip |
| `/sac/places/stops.json` (made by `pnpm build` from `generated/sac/network.json`) | every SacRT station riders can board at, 54 of 55 | none |

- The committed files are built by a script; nothing is typed by hand. `tools/map/check-assets.mjs` holds budgets, box, order and sources without network.
- **`reachOf` is the rule behind a card.** In the Bay: Caltrain's three nearest stations; then BART's and VTA's nearest two when they are closer than the nearest Caltrain station, or that one is past 5 miles (`FAR_METRES`). A BART or VTA station within 400 m of a listed Caltrain station shows as `also` on its line. In a region without a main railway: the three nearest of all its stations, which its stops file holds; without that file nothing can be measured, so there search says it needs a connection.
- Distances are straight-line and labelled so. Only stations with service count, so Stanford is never "nearest".
- Loaded on first use, never in a first script (`apps/web/src/lib/places.ts`). Failing to read `stops.json` means no other agencies' stations, never no places, and is retried on the next search. The service worker keeps `/places/*` network-first and carries it across deploys.
- Muni Metro isn't in search.
