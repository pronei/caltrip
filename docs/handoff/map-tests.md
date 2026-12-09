# Handoff — `map-tests` thread

Written by the thread in its final PR. Scan-able, specific, with file paths. Delete at the end of the pass once the specs carry what is still true.

One package for three issues: #238 (the map pane's owed tests), #229 (the zoom-tap flake) and #221 (the map-trains flakes and the `qa:browser --no-js` screenshot error). Tests only, with two small fixes the tests asked for.

## Shipped

By issue, one commit each.

**#229, `zoomBy` steps from where the camera is heading** (`apps/web/src/baymap/controller.ts`, `camera.ts` › `zoomGoal`; tests `camera.test.ts`, `e2e/map-free.spec.ts`).
- The flake was real and in the app: `zoomBy` eased to `getZoom() + steps`, and `getZoom()` is the last frame drawn. A second tap while the first ease had drawn only to ~11.3 aimed at 12.3, under the snap's 12.5.
- Reproduced without timing by putting both taps in one task (no frame between them): zoom ended at 12.0 and nothing snapped. That is now a test (`two taps before a single frame is drawn still mean two steps in`), with in-in-out (`a tap the other way turns the ease round…`, which used to end at 10 and now ends at 12). Both fail on the old code.
- The issue suggested `map.isEasing()`. MapLibre 6.15's `Map` doesn't have it (only the private camera does); the controller uses the public `isZooming()`. The heading is dropped at `moveend`, kept inside zoom 8 to 15, and ignored when no zooming ease is running (reduced motion included).

**#221, the map-trains half** (`e2e/map-trains.spec.ts`). Both failures were the test sampling something real time moves while it moves only the page's clock. (The device-clock test had a second one of the same kind, still failing 11 of 20 desktop runs after this: `docs/handoff/ci-flakes.md`.) Each was reproduced on a quiet box by simulating the slow runner, and the old test fails under the simulation:
- `with only BART on…`: the dots' colour is read from `queryRenderedFeatures`, which follows the controller by the GeoJSON worker's round trip and a GL frame, in real time; `run()` moves only the fake clock. With the marks source held back 400 ms, 39 of 42 dots still carried the solo colour right after `run()`, as on CI (`#ffff33`). The test now waits for the rendered state with `expect.poll`. Passes at 0, 400 and 2000 ms of lag.
- `a device clock five minutes fast…`: the fixture stamps the service's heartbeat in Node; the page reads it later; that gap is part of the page's clock offset, and a train covers 20 to 40 m of every second of it (CI: 61 m against 50). With the heartbeat delayed 1 s the two pages were up to 240 m apart. The test now holds the device's `Date.now()` (`setFixedTime`) and the service's clock, so the offset is exactly the device's error: 0.0 m at any delay, and 396 m when the app ignores the service's clock (checked by making `pageClock` return `Date.now()`).

**#238, the pane's owed tests**, all eight lines:

| Line | Where |
|---|---|
| Bay and Area not loaded, and failing | `e2e/map-modes.spec.ts`: four tests |
| The phone's Systems button on an Area; and with the Area not loaded | `e2e/map-pane.spec.ts` |
| The put-away pane's fallback, re-armed | `e2e/map-pane.spec.ts` › `a tab hidden past the wait…` |
| Focus when the pane goes away under it | `e2e/map-pane.spec.ts` › `a focusout to nothing from the pane`, with two controls (a related target; a pane that is open) |
| The badge's stale place | `e2e/map-badge.spec.ts` › `a train let go with its system and picked again…`; the existing case's 500 ms sleep now waits for the train to be drawn |
| Stop following, on a phone | `e2e/map-pane.spec.ts` › `Stop following, with the sheet at half` |
| The connecting state | `e2e/map-pane.spec.ts`, held clock; plus the 3 s fallback itself |
| The Sheet's fold | `e2e/map-pane.spec.ts` › `…ending … the fold`; fix in `packages/ui/src/components/Sheet/` |

Each test that guards a line of code was run against a build with that line removed, and went red: `ModeMissing` ignoring `failed`, the head script's `visibilitychange` listener, `onPaneBlur`'s `toPaneButton()`, `toSystems`' `focus()`, the badge host's hide timer, and the zoom heading.

## Choices made (#238 asked)

Each is what main did when this was written, pinned.

1. **The Systems button with the Area not loaded:** the sheet rises to half and focus stays on the button; no heading is focused (it belongs to the Area's chunk) and nothing throws. Needs `serviceWorkers: "block"` to hold the chunk (a worker fetches it past `page.route`).
2. **Stop following on a phone at half, by tap:** focus on the train's row (or on "Caltrain trains now" for a train with no row), the sheet stays at half, the row is in view.
3. **Stop following on a phone at half, by keyboard (Enter):** the row takes focus and the sheet **opens fully**. The kit's rule judges the row at the moment focus moves, while the picked card is still above it, so the row counts as below the fold, though once the card has gone it would have fitted in half. Pinned as is; a rider on a keyboard may find it a jump. If the owner wants half here, `onPick` would move focus after the card has left (`BayMap.tsx`), or the Sheet would skip focus moved by the page itself.
One thing changed that main didn't do: the **Sheet's fold now has a 1px tolerance** (below).

## Fixes the tests asked for

- `packages/ui/src/components/Sheet/Sheet.tsx` and its README: an element ending a sliver past the fold (0.1 px, `bottom` fractional against the body's whole-number `clientHeight`) opened the sheet fully on keyboard focus, with nothing below the fold that could be seen. One pixel of tolerance; flush stays half, 3 px past opens fully, as tested. This is the item "Sheet's fold, to the pixel" in #241, so whoever takes #241 can skip it. `pnpm ds:build` was run (kit touched); the Design System is not republished (WP6).
- `controller.ts` › `zoomBy`, above.

## Stubbed or deferred

- **#221's other half, `qa:browser --no-js` "Unable to capture screenshot": cause found and fixed in the `ci-flakes` thread** (`docs/handoff/ci-flakes.md`). What this thread tried on a devbox (the no-script pass on its own, four contexts at once, one pinned core, throttled renderers, a crashed GPU process) leaves out the part that matters: the scripted pass's four WebGL `/map/` pages running and then torn down just before.
- The keyboard-opens-full choice above, if the owner prefers half.

## Deviations from the spec

None. `docs/` states no behaviour changed here. The Sheet README's one sentence on the fold gained "and more than a pixel of it, since boxes end on fractions of one".

## Known bugs and rough edges

- `e2e/map-free.spec.ts` › `two quick zoom taps still settle on the station they end near` is kept as it was: it passes however the second click lands now that taps step from the heading, but it no longer proves quick taps by itself. The deterministic pair beside it does.

## Noticed outside scope

- `scripts/qa-browser.mjs`: the no-script pass runs after a scripted pass that ends on `/map/` in four WebGL contexts. That was it: see `docs/handoff/ci-flakes.md`.
- `docs/handoff/map-pane.md` › Left over still lists the pane's tests (#238) and the flake (#229) as open; delete those lines when this merges.
