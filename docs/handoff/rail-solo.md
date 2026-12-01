# Handoff: Regional rail alone

A fix the owner reported: with only Regional rail switched on, the map looked broken; with Muni on as well, it looked fine. Two faults, both only in the one-system view.

## Shipped

- **A route with no colour of its own has none.**
  - `tools/map/lib/network.mjs` writes `""` where a route publishes no `route_color`. It used to write `#15171c`, the light theme's ink, which was drawn dark on the dark canvas.
  - `packages/data/generated/network.json` changes in that one field for Capitol Corridor, matching what the fixed builder writes for this feed.
  - `tools/map/check-assets.mjs` accepts an empty colour on any line but Caltrain's.
- **Drawn in its system's token.** `baymap/style.ts` paints a solo line with no colour in its system's token. `baymap/network.ts` › `swatchColor` does the same for the solo key in the sheet (`BayMapPage.astro`) and the departure swatches (`ConnectionsLive.tsx`). Train marks already fell back to the system's colour when a line had none.
- **Lines sharing track the other way round sit side by side.**
  - `baymap/server.ts` › `facings` gives each line a `facing` at build time. A line takes the other side (-1) where facing 1 would draw it on top of a line of its system already placed. "Already placed" means sharing track within 60 m and running within about 25° of each other.
  - `lineFeatures` multiplies each solo offset by its line's facing. Lines and trains both use that offset, so the trains move with their line.
  - Only Capitol Corridor flips this week. It shares 35 km with ACE between San José and Fremont, and the two shapes run opposite ways there.
- **Tests:**
  - the builder (`tools/map/test/build-network.test.mjs`)
  - the style evaluated for a solo line with and without its own colour (`baymap/style.test.ts`)
  - an opposite-way pair, and a crossing that must not flip (`baymap/network.test.ts`)
  - a check on the real data that no system alone draws one line on another (also in `network.test.ts`)
  - a browser test with Regional rail alone at both sizes (`e2e/map-trains.spec.ts`; its offsets helper now reads `facing`)

## Stubbed or deferred

- **Contrast on Railroad Earth.** With one system on, some agency colours are under 3:1 on the dark canvas: ACE 2.17, Muni L 2.69 and N 2.66, ferries Richmond 1.92 and South San Francisco 2.29. Light-theme pale lines lean on the dark casing, which the dark theme doesn't have. This is a design question and is in `docs/design/map-systems-brief.md`.

## Deviations from the spec

- `docs/data.md` said a route with no colour is drawn in ink. It is now drawn in its system's token: on this map ink means Caltrain, and the token holds 3:1 in both themes. `docs/data.md` and `docs/map.md` were edited to match.

## Known bugs and rough edges

- **Flaky with-motion browser tests.** Two tests fail now and then: `map-free.spec.ts` "two quick zoom taps still settle on the station they end near" (3 of 4 runs passed locally) and `map-trains.spec.ts` "going to one system is one Glide" (failed on main's CI after #211). Neither is touched here. No issue yet.
- **A residual overlap at San José.** A few hundred metres where shapes turn into a terminus can still overlap: one offset per line can't follow a shape that changes direction along the way.

## Noticed outside scope

- **The data refresh PR, #212,** was built by the old builder and still carries `#15171c` for Capitol Corridor. Merge this first, then re-run `network-refresh` so #212 is rebuilt from main.
