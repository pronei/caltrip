# Handoff — `traffic` thread (WP20, Map M6, #179)

## The two confirmations (Task 1)

Read on 2026-11-26 from the TomTom Portal Terms & Conditions (<https://docs.tomtom.com/legal/terms-and-conditions>; the old `developer.tomtom.com/legal/terms-and-conditions` redirects there) and the Third Party Product Terms they link (2026.09, <https://www.tomtom.com/en_gb/thirdpartyproductterms/>). The full reading, with every clause quoted, is on #179 (comments 7201894303 and 7202025688). This is a plain reading, not legal advice.

### 1. Allowance and key: not yet confirmed by the owner

- TomTom's public pages give both 50,000 tile requests a day and 2,500 a month. Over the limit, requests get 429 (platform FAQ).
- The cap is the plan's start value, **13,000 tiles a day** (`TRAFFIC_TILES_PER_DAY`): 25 tiles every 3 minutes is 12,000. If the account allows less, lower `TRAFFIC_TILES_PER_DAY` and lengthen `TRAFFIC_EVERY` so a day fits inside 90% of the allowance. If that makes the interval longer than 15 minutes, don't switch it on.
- The code calls the Traffic API's flow tiles (`/traffic/map/4/tile/flow/relative/…`), not Orbis. An Orbis-only key would get 403. The service treats that as a refusal, backs off and says so in `/healthz`.

### 2a. Traffic over a map that isn't TomTom's: allowed

No clause requires a TomTom basemap. These clauses keep TomTom's data apart from OpenStreetMap's:

> **3.1.5.** shall not combine: (i) non-ODbL data in Orbis Map Data with ODbL Data or other data or software in a manner that would subject such non-ODbL data to the ODbL or any other Copyleft License; …

> **20.2.3.** THAT YOU WILL NOT COMBINE THE LICENSED PRODUCTS AND ANY CONTENT DELIVERED BY THE LICENSED PRODUCTS WITH ANY OPEN SOURCE SOFTWARE OR OTHER DATA IN ANY MANNER WHICH MAY RESULT IN THE LICENSED PRODUCTS AND CONTENT DELIVERED BY THE MAPS APIS BECOMING SUBJECT TO THE TERMS OF AN OPEN SOURCE LICENSE AND/OR A COPYLEFT LICENSE.

The traffic file is its own layer and is never written into the OSM tiles or snapped to OSM roads. The committed illustrative sample is traced from OSM by hand and holds no TomTom data.

Attribution:

> **17.3.** … For all other Maps API services, you agree to implement to the TomTom Copyright API in order to generate the applicable copyright and logo attribution.

The service asks TomTom's Copyright API for its caption (`/map/2/copyrights/caption.json`, at most once a day) and puts it in the file's `attribution`. The page shows "Traffic ©TomTom" beside "© OpenStreetMap contributors" while traffic is drawn, and falls back to "© TomTom" until the caption is had.

### 2b. A server holding a reduced copy: the terms say no; the owner decided to build anyway

> **11.4.** The caching or storing of any Results shall be prohibited except that you may cache Results delivered by the Licensed Products provided that: … **Nothing under Clause 11.4 entitles any form of caching for the purpose of scaling results to serve multiple clients or users.**

Clauses 11.6.1 (no derived database) and 11.6.7 (no copying, modifying or sublicensing) point the same way. The owner ruled on #179: build it. Nothing in production uses TomTom yet, and the key is used for internal evaluation (clause 2.2). Without `TOMTOM_API_KEY` the service never calls TomTom.

**Before setting the secret on the public `caltrip-live`, the owner settles 11.4.** Either TomTom gives written permission (a separate written agreement takes precedence over these terms), or the key goes only on a private instance. Clause 12 (riders accept an end-user licence) and the 2.1/2.2 wording (Permitted Solution, Evaluation Use) also go into that question.

## Shipped

- **Live service** (`services/live`):
  - `internal/traffic/tiles.go`: which tiles (25 at z10 over the Bay's freeways), fetching one (`roadTypes=[0,1,2]`, `margin=0`, gzip), the Copyright API caption, and reducing a tile to slow segments. Each segment is clipped to its tile and projected exactly to the tile's edges.
  - `internal/traffic/traffic.go`: the refresh (four at a time, 20 s, all or nothing), the idle rule, the daily cap and the spend assumed at start, the 15-minute back-off after a refusal, and the file (simplified, 5 decimals, ≤ 150 KB gzip).
  - `GET /traffic` and `/healthz` › `traffic` in `internal/server/http.go` and `poller.go`. The env in `cmd/live/main.go`. The secret documented in `fly.toml`. The sample in the image (`Dockerfile`). The `README.md` Traffic section.
  - `testdata/traffic/`: `tile.pbf`, hand-written in the test, and `illustrative.json`, traced from OSM. See its `README.md`.
- **Kit**: `traffic-1` to `traffic-4` in `packages/ui/src/tokens/tokens.json` and their tests in `packages/ui/test/tokens.test.ts`; the table is in `packages/ui/README.md`. Not republished.
- **The map** (`apps/web/src/baymap/`):
  - `traffic.ts`: parsing, words, heat points, storage, and `startTrafficPoll`.
  - `trafficLayers.ts`: lazy; the two layers.
  - `TrafficRow.tsx`: the row and `useTraffic`.
  - `trafficPaint` in `style.ts`, the row slot in `sheets.tsx` (`traffic` prop), the mount and the credit in `islands/BayMap.tsx`, and three classes in `BayMap.module.css`.
- **Browser tests**: `apps/web/e2e/map-traffic.spec.ts` has 24 tests: 10 behaviours at both sizes, plus axe with the layer on in light and dark at both sizes. The fixture is `e2e/fixtures/traffic.json`, the illustrative sample with `source: "tomtom"`. `TRAFFIC_SHOTS=<dir>` keeps the screenshots in this folder: `traffic/bay-*` (the glow) and `traffic/near-*` (I-880 at zoom 12.2).
- **Docs**: `docs/map.md` › Traffic, and a row in `docs/facts.md`.

## Final values

| constant | where | value |
| --- | --- | --- |
| `BBox`, `Zoom` | `internal/traffic/tiles.go` | lon −122.75…−121.5, lat 37.0…38.2 at z10: 25 tiles, x 162–166, y 394–398 |
| steps | `StepOf` | 1 under 0.75 of free flow, 2 under 0.5, 3 under 0.25, 4 closed (`road_closure`) |
| `TRAFFIC_EVERY` | env | 3 min (12,000 tiles a day at most) |
| `TRAFFIC_TILES_PER_DAY` | env | 13,000, a UTC day; the spend so far is assumed at start |
| idle | `Options.IdleAfter` | 15 min with no request for `/traffic` means no fetching |
| refusal back-off | `refusalBackoff` | 15 min |
| `MaxAge` | `traffic.go` | 15 min, then `/traffic` answers 503 |
| simplification | `toleranceM` | 15 m, doubling until the file is ≤ 150 KB gzip |
| ramp | `tokens.json` | Daylight `#9a7a10 #9a4c18 #7a3319 #5e1524`; Railroad Earth `#f6c95c #f49050 #d47458 #bf5670` |
| widths | `trafficPaint` | 2, 3, 4.5, 4.5 px; step 4 dashed 1.5-1 |
| glow to lines | `trafficPaint` | heat 0.8 → 0 and lines 0 → 1 between zoom 10.6 and 11.5 |
| heat points | `heatPoints` | every 300 m, weight step ÷ 4 |
| page poll | `TRAFFIC_POLL_MS` | 60 s while on and visible, never sooner |
| map pages' first script | `pnpm check` | 58.8 KB gzip (cap 70) |

## Stubbed or deferred

- **The production check** (Task 7 Step 4) waits for the merge and the secret: `/healthz`'s `traffic`, and the layer against a traffic map at the same minute. Its result goes on #179.
- **The allowance and the key's API** (Task 1 Step 1) are still unconfirmed by the owner. The cap is the start value; see 1 above.
- **TomTom's clause 11.4** is the owner's to settle before `TOMTOM_API_KEY` is set on the public `caltrip-live` (2b above).

## Deviations from the spec

- **Task 1 said stop if the terms forbid the server copy.** They do (11.4). The owner ruled on #179 to build it, since the key is for internal evaluation and nothing in production uses it. The secret is the gate.
- **The ramp's start values** failed 3:1: Daylight step 1 against `canvas` and `map-road`, and Railroad Earth step 4 against `map-road`. Railroad Earth step 2 was also ΔE 6.8 from `system-muni`. Each was moved along amber to oxblood. A test now holds every step at least ΔE 15 from every system colour, as well as ΔE 20 from `signal`.
- **The attribution** is TomTom's own caption, which clause 17.3 asks for, not a fixed "© TomTom".
- **A refusal mid-refresh** stops new tiles at once, but tiles already in flight (up to three besides the refused one) finish. The plan's test said "the other 22 are not fetched"; the test asserts at most 4.
- **Projection**: the plan named `orb`'s `ProjectToWGS84`, which moves every point half a tile unit (about 4 m at z10). `toWGS84` projects exactly, so tile edges meet.
- **TrafficRow** takes a `disabledNote` ("Traffic needs the live service") for a build with no `PUBLIC_LIVE_URL`, as the plan's text says. Its test is `traffic-row.test.ts`, not `.tsx`: the web package's Vitest only includes `*.test.ts`.
- **`docs/map.md` › Stack** still calls `slot-traffic` empty. That line is shared with WP18's `slot-vehicles` and was left alone; the Traffic section says what goes under the slot.

## Known bugs and rough edges

- **The first request after a quiet spell** (nobody asked for 15 minutes, so the copy is too old) waits for the refresh it starts, up to 8 s, so the rider gets the file rather than "isn't available" for a minute (`WaitRefresh`).
- **When the budget forces a coarser tolerance**, stretches shorter than it (30 to 60 m at tile seams) are dropped and show as small gaps. At the first tolerance (15 m) nothing visible is lost.
- **Follow-ups the final review raised, not done here:**
  - A 204 from TomTom for an empty tile would fail the refresh. Unconfirmed that TomTom sends one.
  - `lastError` "daily cap reached" stays in `/healthz` after midnight UTC until the next refresh.
  - `If-None-Match` with a list of ETags gets no 304.
  - One failed poll clears the drawn roads for a minute.
  - `line-cap: butt` can notch a bend at a tile seam.

- **The glow is a heatmap**, so overlapping slow stretches look slower than either one alone at Bay zoom. Close in, the lines are exact.
- **On a 390-wide phone** the attribution line, with "Traffic ©TomTom" added, fits one line in the screenshots. A longer caption from TomTom could wrap.

## Noticed outside scope

- None.
