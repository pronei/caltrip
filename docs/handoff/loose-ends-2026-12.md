# Handoff — loose ends, December 2026 (#263, #241, #239, and housekeeping)

One PR to `main`: "loose ends: the map's script budget, Sheet and SystemCard, the map pane, and housekeeping". The issues are the brief for their parts. Commits are in the issues' order (#263, #241, #239), then housekeeping.

## Shipped

### #263: `/map/`'s first script in the deployed build, and the check that missed it (both halves done)

- **The check.** `apps/web/e2e/script-size.spec.ts` runs `scripts/script-size.mjs` on the build the browser tests run against and fails if any page's first script is over 70 KB gzip (71,680 B), naming the pages and their bytes. CI's `e2e` job builds with `PUBLIC_LIVE_URL=http://live.test` (and `PUBLIC_E2E=1`, whose `__caltripMap` hook adds 45 B to `/map/`, so it errs on the strict side), as `deploy.yml` builds with the repository variable, so CI now measures the first script production ships. With the budget set to 70,000 B the test fails on this branch's `/map/` (70,729 B), so it bites. Locally: `PUBLIC_LIVE_URL=http://live.test pnpm build && pnpm check` (`docs/adr/0002-island-runtime.md`, `docs/map.md` › Performance budget). No workflow changed; see Deviations.
- **The map.** `apps/web/src/islands/BayMap.tsx` imported `locate` from `lib/places` statically, which put the whole place-search chunk (1,440 B gzip: the gazetteer loaders, `LOCATE_COPY`, `planPair`) in `/map/`'s first script. `locate` is re-exported from `apps/web/src/baymap/chrome.ts`, which loads beside the controller; "Show where I am" calls `chrome.locate()` (the chrome is there once the button shows) or imports the chrome first if it failed to load. Nothing the map does changed, and the budget is still 70 KB.

`pnpm --filter @caltrip/web size --json` (gzip bytes; framework / app / inline / total):

| build | page | `main` @ a7b10d5 | this branch | change |
| --- | --- | --- | --- | --- |
| no `PUBLIC_LIVE_URL` (CI's `build` job) | `/map/` | 8,707 / 59,418 / 3,322 / **71,447** | 8,707 / 58,134 / 3,322 / **70,163** | −1,284 |
| | `/map/22nd-street/` | 69,461 | 68,126 | −1,335 |
| | `/map/22nd-street/platforms/` | 66,463 | 65,160 | −1,303 |
| `PUBLIC_LIVE_URL=http://live.test` (the deploy's script) | `/map/` | 8,707 / 59,944 / 3,322 / **71,973** | 8,707 / 58,655 / 3,322 / **70,684** | −1,289 |
| | `/map/22nd-street/` | 69,988 | 68,652 | −1,336 |
| | `/map/22nd-street/platforms/` | 66,992 | 65,681 | −1,311 |

The cap is 71,680 B; the live `/map/` has 996 B to spare. The `e2e` job's build (`PUBLIC_E2E=1` as well) puts `/map/` at 70,729 B, `/map/santa-clara/` at 68,696 B and `/map/santa-clara/platforms/` at 65,728 B. By step, in the live build: `locate` out 71,973 → 70,547; #239's fixes +162 → 70,709; the housekeeping refactors −18 → 70,691; the final build 70,684 (a few bytes move with chunk names). The issue's 71,980 used the production URL, 12 characters longer than `http://live.test`, which gzips to 7 bytes more.

### #241: Sheet and SystemCard (all seven boxes done; kit only, one commit each, README and preview updated)

1. **Sheet at peek, with a keyboard.** `packages/ui/src/components/Sheet/Sheet.tsx` › `onFocus`: on a persistent bottom sheet at peek, keyboard focus entering the body (the body itself, which joins the tab order when it scrolls, or anything in it) asks for half. The side-pane guard (handle hidden from 900px) now reads the glance's button too, which stands in for the handle at peek. Not for a click or tap, nor for a sheet that isn't persistent. Kit tests in `packages/ui/test/surfaces.test.tsx` › "Sheet at peek, with a keyboard"; browser tests in `apps/web/e2e/map-pane.spec.ts` at 390×844: Tab from the glance goes to half with what has focus in view; a pointer's focus on a body link leaves it at peek.
2. **The glance.** A falsy glance (`false`, `""`, `null`, `0`) is none: the handle and the header, never an empty button. The prop's doc and the README say the glance is phrasing content only.
3. **The fold, to the pixel.** The 1px tolerance was already on `main` (`Sheet.tsx`, and the browser test at 0, 0.4 and 3px). A kit test now pins it (flush, 0.4 and 1px stay at half; 1.5 and 3px open fully); without the tolerance it fails. The README already said so.
4. **SystemCard, unmounted.** Tests only (`packages/ui/test/systemcard.test.tsx`): unmounted during a pending rest, no timer is left and nothing fires; during a peek, the document `keydown` listener goes. The README says so.
5. **SystemCard, removed while hovered.** `SystemCard.tsx`'s listener effect keeps whether the mouse is on its head and calls `onHead(false)` on cleanup, so `useSystemCards` drops the rest, the peek and the Escape listener. Tests remove a card from the list during its rest and during its peek; they failed first.
6. **Upward peek.** Documented, not changed: the direction is measured once, as the card starts to peek; a scroll or a card above pinning doesn't re-measure, so an open key never flips under the pointer (README, `SystemCard.tsx`, `useSystemCards.ts`, the preview's caption).
7. **A `rest` duration.** `packages/ui/src/tokens/motion.json` `dur.rest: 150` → `--ct-dur-rest` (regenerated `tokens.css` with `pnpm tokens`), `DUR.rest`, `useSystemCards`' default `restMs`, the Motion card, `docs/kit.md`. The app: `BayMap.module.css` uses `var(--ct-dur-rest)` for the pane button's tip and `PANE_TIMES` no longer hands `--rest`; `baymap/TrainCard.place.ts`' `REST_MS` reads `DUR.rest`.

React 18 and 19: nothing new beyond refs and effect cleanups. The kit's tests run on React 19 (the only React installed; no dependency may be added), and the app runs the same code on Preact in the browser tests.

### #239: the map pane (boxes 1 to 6 done; box 4's iOS half and box 7 left, below)

1. **A pane toggle during a shortcut's Glide.** `apps/web/src/baymap/controller.ts`: `go`/`showStation` keep where their move ends (`goHeading`, set after `easeTo`, cleared at `moveend`, as `zoomHeading` is); `repad` re-issues that move with the new padding while it runs, framing an Area again for the new viewport. Browser tests at 1440×900 with motion on, both "Hide panel" and "Show panel"; they failed without the fix.
2. **A late focus grab.** `BayMap.tsx` › `paneButtonRef`: the button takes focus as it mounts only while focus is nowhere (the body) or still in the pane; the flag is cleared either way. Browser tests: focus moved on stays put (failed first); focus nowhere goes to the button.
3. **"Show it" with nothing to show.** A system with no extent points inside the ring is left out of the off-screen list (`baymap/systems.ts` › `newlyOffScreen`, unit-tested). Fitting its line shapes instead was not done. None is like that this week.
4. **The dimmed shortcuts' reason** shows on `:focus-visible`, `:hover` and `:active` (`BayMap.module.css`, its reduced-motion twin too). Browser test in `e2e/map-shortcuts.spec.ts`: after a mouse click it goes with the pointer; the keyboard shows it.
5. **Two timetable links on a quiet line** (Capitol Corridor's and ACE's at Santa Clara and San Jose Diridon): `pane/ChangeHere.tsx` and `pane/area.module.css` put the links in one inline, wrapping flex row whose rows are 44px apart; side by side they are the same 20px line. Browser test at 390×844, narrowed in the page so they wrap (this week's words fit a phone): each link's hit area is 44px and clear of the other's; it failed first.
6. **The sheet's move to full.** Kit commit: `.persistent.full` is a height (`calc(100% - 72px)`, `top: auto`), and the kit gives a persistent bottom sheet `transition: height` with Doors (below 900px for `auto`), none under reduced motion, none of its own for the side pane. App commit: the map's duplicate height transition goes. Its query is `max-width: 899.98px` rather than range syntax, for the Design System bundle's older browsers (the app's minifier writes a range either way). The reduced-motion twin is `.persistent:is(.bottom, .auto)`, which keeps the module's minified CSS under Astro's 4 KB inline limit (4,106 B with the two selectors written out, which linked `Sheet.css` from all 280 pages instead of inlining it as `main` does); the build inlines it again. Browser tests: half to full runs a height transition and ends 72px below the top; with reduced motion it doesn't.

### Housekeeping (three items; the others found are below)

1. **One `storage()` and `currentTheme()`** (`apps/web/src/baymap/device.ts`) for `islands/BayMap.tsx` and `baymap/TrafficRow.tsx`, which had the same two helpers word for word. Tests unchanged. Bytes: none saved (live `/map/` 70,709 → 70,711; gzip had folded the copies), so it is for the reader.
2. **`fromMinutes` never writes minute 60** (`packages/data/src/time.ts`). `fromMinutes(119.6)` gave `"01:60"`, `addMinutes("17:59", 0.75)` `"17:60"`; the test came first (`packages/data/test/time.test.ts`). Every caller passes whole minutes, for which the result is unchanged, so nothing a rider sees moves.
3. **One `HHMM` formatter.** `baymap/ConnectionsLive.tsx` and `baymap/pane/OnTheMap.tsx` made their own en-GB 24-hour formatter beside `words.ts`'s en-US one. A test first pins equal output for every minute of both 2026 DST change days and a winter night (`baymap/words.test.ts`); then both use `words.ts`'s. Live build: `/map/` −20 B, `/map/<station>/` −66 B, `/map/<station>/platforms/` +4 B.

## Stubbed or deferred

- **#239 box 4, iOS Safari.** What a tap on a dimmed shortcut does there is unchecked: no device here, and WebKit doesn't launch (below). The `:focus-visible` change is in; `docs/map.md` says the iOS half is unchecked.
- **#239 box 7, Firefox and WebKit projects.** Not added; `apps/web/playwright.config.ts` and CI's install step are unchanged. Checked here: `playwright install firefox webkit` downloads them, but neither launches ("Host system is missing dependencies": `libGLESv2`, `libhyphen`, `libx264`, `libgtk-4`, `libwoff2dec`, `libmanette`, `libevent-2`, `libopus`, GStreamer, `libdbus-glib-1`, `libXtst`, `libasound` among them), and the user (uid 20000) has no root for `--with-deps`. Of the focus cases, the three "a focusout to nothing from the pane" tests and this PR's two "mounting after the pane went away" tests dispatch their `focusout` themselves, so they don't depend on an engine's firing it; the real resize case ("widening past 900px with the pane put away and focus in the sheet…") is the one that rests on Chromium firing `focusout` from an element just hidden. A machine with root (or CI with `--with-deps`) can add the two projects for those tests.

## Deviations from the spec

- **#263's check is a browser-suite test, not a change to `ci.yml`.** The plan (and the issue's first option) had CI's `build` job build with `PUBLIC_LIVE_URL=http://live.test`. Delivery's push was refused: the GitHub App that pushes this branch may not create or update `.github/workflows/*` without the `workflows` permission. So no commit here touches a workflow, and `e2e/script-size.spec.ts` holds the budget on the `e2e` job's build, which already has the live URL. If the owner also wants `pnpm check` itself to see the live build, they can add to `ci.yml` › `build`'s `pnpm build` step `env: { PUBLIC_LIVE_URL: http://live.test }`; the test then stays as a second guard.
- **Housekeeping is three items, not six.** The plan's other candidates didn't qualify; see "Found, not done".
- **#239 box 3** takes the issue's first option (leave such a system out), not fitting its line shapes. `docs/map.md` › Systems says so.

## Known bugs and rough edges

- **`pnpm e2e` on a devbox with `PMTILES_URL` set.** The production tiles' CORS allows `http://localhost:4321` and the Pages origins, so with 4321 taken (`E2E_PORT=...`) every map test fails at "The map couldn't load here". Build the e2e build without it, as CI does: `env -u PMTILES_URL PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build && E2E_PORT=4391 pnpm e2e`.

## Found, not done

- `apps/web/src/islands/BayMap.tsx:343`: the hydration effect lists `[p.shortcut]` and never reads it. Island props don't change, so no work is saved by narrowing it; left as is.
- `services/live/internal/sse/broker.go:126` and `:161`: `Subscribe` makes a topic for its name and `Unsubscribe` never deletes one that was never published. Not a leak: `internal/server/http.go:46-76` resolves every name against the schedule (30 stations, the timetable's train numbers, three fixed topics), so the map is bounded. Deleting an empty, never-published topic on `Unsubscribe` would be tidier.
- `packages/ui/src/components/StationPicker/StationPicker.tsx:85`: the idle callback that preloads the picker isn't cancelled on unmount; `fetchOpen` then sets state on an unmounted picker (a no-op in React 18 and 19).
- `apps/web/playwright.config.ts`: a run on a port other than 4321 can't load the production tiles (above); the config could unset `PMTILES_URL` for its preview, or the docs could say so.

## What could not be checked here

- The Cloudflare Pages preview and Lighthouse (they need the pushed PR).
- iOS Safari (no device), Firefox and WebKit (don't launch here, above).
- The kit's tests on React 18 (only React 19 is installed).
