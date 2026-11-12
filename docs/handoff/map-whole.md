# Handoff — `map-whole` thread (WP2, #68)

Written in PR #79. `docs/map.md` carries the spec; this file is what the next thread needs on top of it.

## Shipped

- **Kit** (`packages/ui/src/components/PlatformPlan/**`, `packages/ui/src/components/Sheet/**`): PlatformPlan `trackLabels`, per-train `direction`, `closedTracks`; Sheet `persistent` (labelled region, no Close, Escape ignored, focus never moved; the map only), `subtitle`, `onHeightChange` (the handle becomes a button), `side="auto"` (bottom sheet below 900px, side panel from 900px), and a peek height from `--ct-sheet-peek`. READMEs and preview cards updated; both cards checked under React 18 UMD. Not republished (WP6).
- **Stub swap**: `apps/web/src/map/stubs/` is gone; the map uses `@caltrip/ui` throughout.
- **Real data**: `apps/web/src/map/server.ts` (build time, imports `@caltrip/data/caltrain`), `timetable.ts` (positions and boards over the package's `createSchedule`, with the real-time layer applied), `corridor.ts` (stations + measured line, passed to everything that places things on the line), `model.ts` (the map's types on top of the package's), `connections.ts`, `plans.ts`, `apps/web/src/pages/map/timetable.json.ts`. The five stand-ins in `apps/web/src/map/data/` are deleted; `corridor.json` is now only the drawn line and each station's place on it.
- **Tiers**: Line (#24), Area (#25, `tools/map/lib/area.mjs` and the rewritten `apps/web/public/map/connections/*.json`), Station (#26, the Diridon plan).
- **Dev tiles (#57)**: `apps/web/src/map/tiles.ts` (`WholeFileSource`), the controller's basemap-error note.
- **Production tiles**: `.github/workflows/tiles.yml`, `tools/map/r2-cors.json`, `tools/map/README.md` › Production tiles on R2. Dispatched three times from this branch; the archive (z7–14, 4.44 MB, Protomaps build 20261112) is in the bucket. From the devbox the public URL answers a ranged request with `206` and `content-range` and serves the whole file with `200`; the archive renders z13–14 roads and creeks at the Area tier.
- **Tests**: `apps/web/src/map/timetable.test.ts` (5:57 PM positions, 153 boarding, 154's delay, an empty slice, the Diridon and San Francisco boards), `tiles.test.ts` (the fixture read whole, the 404 path), `map.test.ts` (corridor from the package, connection cards), `style.test.ts` (dashed corridors, named stations). `tools/map/check-assets.mjs` now checks the stations against `@caltrip/data` and the Area GeoJSON's corridors.

## Stubbed or deferred

- **Real-time layer**: still the fixture scenario's (`@caltrip/data/fixtures` `realtime`), passed through `/map/timetable.json`. WP4 swaps `timetableFeed()` (`apps/web/src/map/timetable.ts`) for the browser client's `subscribe("vehicles")`; the island only needs `subscribe(cb(vehicles, at))`. The LiveDot age is the fixture's 8 s plus the clock, so it goes stale; WP4 makes it real.
- **Connections** stay tools/map output (`connections.json`, the per-station GeoJSON) until `@caltrip/data` covers the regional operators. Rebuilding them needs `TRANSIT_511_API_KEY`; this thread had none, so the committed GeoJSON was rewritten from itself through `lib/area.mjs` (what `build-connections.mjs` now does), and `build-corridor.mjs` / `build-connections.mjs` were changed but not re-run (no key on the box).
- **Owner steps for production tiles**, in order:
  1. **Bucket CORS.** Neither token may set it: the R2 token is object-scoped (`PutBucketCors` → AccessDenied) and `CLOUDFLARE_API_TOKEN` has no R2 permission (wrangler: Authentication error 10000). Paste the policy in `tools/map/README.md` (R2 → the bucket → Settings → CORS policy), or give a token R2 bucket-settings permission and re-run the workflow. Until then a browser on the Pages origin can't read the tiles (the map would show its "background map couldn't load" note).
  2. **`PMTILES_URL`** in the Pages project (Production and Preview): `${R2_PUBLIC_URL}/caltrain-corridor.pmtiles`. Until then previews and production use the dev fixture, which now loads on Pages.
- **Cloudflare's bot challenge** on the bucket's custom domain answers GitHub's runners with `403` and `cf-mitigated: challenge`, so the workflow can't verify CORS from GitHub (it warns). Browsers are rarely challenged, but `fetch()` can't answer a challenge, so a security rule that skips `/caltrain-corridor.pmtiles` is worth adding.
- **Logs**: GitHub prints `vars.*` in each step's env, so the bucket name and public URL appear in the tiles runs (private repo; the public URL also ends up in every built page once `PMTILES_URL` is set). The workflow also reads `secrets.R2_BUCKET` / `secrets.R2_PUBLIC_URL` if the owner prefers them masked. The second run's logs were deleted: wrangler's error output printed the account's name and email (now redirected to a file).

## Deviations from the spec

- **Canvas comparison**: this session couldn't open the canvas (the shared browser isn't signed in to claude.ai). The tiers follow the boards as #24, #25 and #26 describe them.
- **Area bus corridors at San Jose Diridon**: #25 describes one corridor "22/522/500". The rule here (a route joins a busier one it runs along for 60% of its length near the station) gives two: "Rapid 500 · 68" and "22 · Rapid 522". A general rule beats a hand-picked one for 30 stations; tune `SHARED_SHARE` in `tools/map/lib/area.mjs` if the owner prefers one line.
- **BART at Millbrae** is dashed: it runs beside the Caltrain line there, which is what the shared-track rule measures.
- **"Live · 8 s ago"** (#24) is the fixture layer's age, growing with the clock, so it becomes "Stale" after 90 s rather than claiming freshness it doesn't have.
- **Kit Sheet `side="auto"`** uses a 900px breakpoint inside the kit (the app's wide layout starts at 900px); there is no breakpoint token.

## Known bugs and rough edges

- **LogoWell words**: the 36px well fits five letters a line; tools/map's agency table now uses `SAM TRANS` and `C.ORG`.
- **Script budget (D2)**: `/` grows 5.7 KB gzip because the kit's barrel chunk now carries the map's kit components to every page. One line in `packages/ui/package.json` fixes it (#77); the owner was asked on #68 whether it belongs in this PR.
- **Compass glyph**: the kit's needle is the navigation-arrow icon #24 objects to (#78, kit).
- **Line tier names**: at phone zoom some Express names (22nd Street, Millbrae, Hillsdale, Sunnyvale) lose to their neighbours or to a chip; names show where they fit, as the spec says.
- `docs/kit.md` › Map/Overlays don't list the new PlatformPlan and Sheet props; the components' READMEs do (outside this package's paths; WP3's fold-back).

## Noticed outside scope

- #77 (kit `sideEffects`), #78 (Compass needle).

## Screenshots

From the preview deploy (dev tiles, which Pages now serves), 2026-11-12, in `docs/handoff/map-whole/`: `<tier>-<width>-<theme>.jpg` for Line (`/map`), Area (`/map/san-jose-diridon`) and Station (`/map/san-jose-diridon/platforms`) at 390×844 and 1440×900, light and dark. `area-production-tiles-1440-light.jpg` is the production archive from the bucket at the Palo Alto Area tier (z13–14 roads and creeks), served to the page in place of the dev fixture because the bucket has no CORS yet.
