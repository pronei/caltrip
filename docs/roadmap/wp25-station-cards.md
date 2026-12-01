# WP25 Map: a card for any station, by tap, snap or double tap

Labels: `map`, `screen`, `live`, `data`, `a11y`. Branch: `thread/station-cards` from `main`. Agent: any; the service's view and the pick rules both want care.

You are one thread making every other system's station on the map something a rider can pick. Today only Caltrain's stations answer: a tap goes to the station's Area, and only they snap. BART's, VTA's, Muni's, the ferries' and regional rail's stops are drawn and do nothing. The owner wants a card beside the station's mark with its next departures, picked by a tap, by the map settling on it when close in, or by a double tap that goes to the closest station. Read `CLAUDE.md` (Component rules, Motion, Data honesty, the `services/live` paragraph), `docs/map.md` (Pages and shortcuts, What shows at each zoom, Picking a train), `docs/live-service.md`, `docs/handoff/live-systems.md`, `docs/design/README.md`, and the design: [`docs/design/station-card/`](../design/station-card/README.md), its boards and board 5, the spec.

**Depends on:** WP22 (#203) merged: a station can be picked from the zoom its mark is drawn, and that table is WP22's. WP23 (#204) merged for milestone 7 only, whose list lives in WP23's system card; if it isn't in when you get there, say so on the issue, ship the other milestones and leave 7 as the one open item. WP24 (#205) adds the train card this one is the sibling of: if it is merged, share its shell rather than keep a second copy. WP24 also touches `controller.ts` and `islands/BayMap.tsx`, so rebase on `main` before the PR.

**Owner, before this starts.** The owner chose on 2026-12-01: a card beside the mark with the pane left alone, next departures and no route to Caltrain, tap or snap, a double tap that goes to the closest station and picks it, and look A (the board). The spec board marks six more lines **proposed**; they are the design's, not the owner's yet. Confirm or change each on the issue: one pick at a time; the pick in the address as `?stop=`; the phone's placement of the card; the sheet lowering to its peek on a pick; a "Stations" list in each system's card as the keyboard's way in; a new view in the live service.

**What the boards can't show.** Every departure time on the canvas is illustrative except the ferries' (the weekday timetable's 6:00 PM sailings): BART, VTA and Muni have no timetable in Caltrip, so build from the feeds and never from the boards' figures. The backdrops are the Map pane canvas's boards for a map moved away from Caltrain, so the picked station sits off-centre on them; after a snap or a double tap it is brought inside the visible map, as the spec says.

## What to build

### In the service

1. **One station's next departures, for any station in the network file.** A new view, `stop/<id>` (`GET /sse/stop/{id}`, `GET /now/stop/{id}`), where the id is the network file's (`bart:macarthur-bart`). Under the usual header (`asOf`, `stale`, `source`) it carries one `ConnectionSystem`, the shape an entry of the `connections` view's `systems` already has: the station and its name, its feed's `stale` and `asOf`, the next four departures soonest first (`ConnectionDeparture`: the line with its name and colour, the destination, the time, a `source` of live, estimated or timetable, the provenance) and the `note` for a silent system. The page's words for both views are then the same code. Keep departures to the next 60 minutes.
   - BART's come from its own stop-time feed and are `estimated`; VTA's and Muni's from 511's regional predictions; ferries' and regional rail's from their feed, or from the timetable (`Timetables.Next`) labelled `timetable` when the feed is silent.
   - **Nothing is guessed.** A silent BART, VTA or Muni feed gives no departures and the view says the system is silent; `stale` follows that system's feed, not Caltrain's.
   - An unknown id is a 404 on `/now` and `not-found` on `/sse`. A Caltrain station isn't served here: it has `station/<id>`.
   - **It costs 511 nothing.** It reads feeds that are already polled; a test pins the requests an hour of the default intervals at today's figure.
   - Additive: nothing else on the wire changes.
2. **The view on the page.** In `packages/data/src/live`: its type, the topic `"stop:<system>:<id>"`, the normaliser and patch, a `subscribe` overload, and a fallback that is silent (no scenario times for other systems).

### On the map

3. **The pick.** A 44px target round each drawn stop mark of a system that is switched on (`LAYER.systemStops`). A train over a station's mark still wins the tap, and Caltrain's marks do what they do now. The pick lives in the address as `?stop=<system>:<id>` (`history.replaceState`, never stored); anything else in `?stop` is ignored. One pick at a time: picking a station clears `?train`, and picking a train clears `?stop`. Switching the station's system off lets it go.
4. **The picked mark and its name.** 22px: a `surface` disc, a 4px ring and a 6px centre in the system's colour, a 2px `surface` halo. Its name shows while it is picked, whatever the zoom, and wins a collision with another name. It doesn't pulse. Roll in, 180 ms; reduced motion, it is simply there.
5. **The card** (`apps/web/src/baymap/StationCard.tsx`), to boards 1, 3, 4, 6 and 7 and the spec.
   - Head: the system's tile and glyph, the name (the feed's, without a trailing "BART" or "Station"; one tested function), the system and how many lines stop here, a real close button with a 44px target. The page's network has no stop lists today (`pageNetwork` drops them), so the count is one small number on each station, added in `baymap/server.ts`; say in the handoff what it adds to `/map/network.json`.
   - Rows: the next four in time order, three under 900px. Destination; the line's own colour as a swatch with the line's name beside it; TimeDisplay; "in 4 min", never negative, "now" at zero.
   - The source line, in the service's words: "Estimated from BART's stop times", "Live from 511", "From the timetable. No live times right now."
   - Without rows: "No live times right now" for a silent system, "Nothing expected in the next hour" for a live and empty one, "Live times are out of date" for a stale one, and a two-row Skeleton until the view comes.
   - Where it sits: from 900px, right of the mark, 32px from its centre and centred on it; flipped left where it would reach the controls or the pane; slid to stay between the header and the shortcuts. Under 900px, under the mark, 12px inside the screen's edges, above it when the mark is in the lower half; never under the controls or the sheet, and a pick with the sheet at half or full lowers it to its peek.
   - It follows its mark as the map moves, and is hidden while the mark is off the visible map.
   - Closing: the button, Escape, a tap on the empty map, picking something else.
   - Screen readers: a group labelled "MacArthur, BART station"; one polite status when it opens ("MacArthur, BART station. Next: Yellow line to Antioch, 5:59 PM, in 2 minutes. Estimated from BART's stop times."); later changes to the times aren't announced.
   - Motion: Arrive from the mark's side (8px and opacity, 220 ms), Depart in 165 ms; figures swap at once and travel at most 8px; reduced motion, no travel.
   - Its code and the view's client load with the map's lazy chunk; the stream is open only while a card is.
6. **Snap.** `snapTarget` stays Caltrain-first: a Caltrain station inside its own 600 m wins and goes to its Area as today. Otherwise, at zoom 12.5 or closer, a move that ends with a drawn station of a switched-on system within 600 m of the centre picks the nearest. A pick the snap made is let go when a move leaves its range; a pick made by a tap, the list or a double tap stays until it is closed.
7. **Double tap.** The map library's own double-tap zoom is switched off (`doubleClickZoom`). A double tap, or a double click, goes to the drawn station of a switched-on system closest to the point: the camera Glides to at least zoom 13 with the mark and its card inside the visible map, its length from the distance (`brakeZoom`), and the station is picked. On a Caltrain station it does what a tap does. Pinch, the wheel, the zoom buttons and the keyboard are unchanged, so nothing depends on the gesture (WCAG 2.5.7).
8. **The keyboard's way in (after WP23).** A "Stations" list in each system's card in the pane: real buttons in line order, `aria-pressed` on the picked one. Choosing one moves the camera as a double tap does and puts focus on the card; Escape closes it and returns focus to the button. The lines' stop lists aren't on the page today; load them as their own small file the first time a list is opened, so `/map/network.json` doesn't grow by them.

## You own

- `services/live/internal/netview/` (the new view, its diff, its types and tests), the routes in `internal/server/http.go`, `README.md` › Payloads
- `packages/data/src/live/**` for the type, the topic and the client
- `apps/web/src/baymap/{StationCard,stops}.*` (new), `selection.ts` (the `?stop` pick), `camera.ts` (the snap for other systems, the double tap's framing), `controller.ts` (tap, double tap, snap, the picked mark), `words.ts` (names, the status line, the source words), `server.ts` (the count, the stop lists' file) with its route beside `/map/network.json`'s, `BayMap.module.css` for the card and the mark, a few lines of `apps/web/src/islands/BayMap.tsx`, and their tests
- For milestone 8, the stations list inside WP23's system card (`sheets.tsx`, and the kit's SystemRow or SystemCard with its README and preview, in its own commit)
- `apps/web/e2e/map-stop-pick.spec.ts` (new)
- `docs/map.md`, `docs/live-service.md`, `docs/handoff/station-cards.md`

## Milestones (one commit each, one PR at the end)

1. The `stop` view in the service, with tests on the replay.
2. The view on the page: type, topic, fallback.
3. The pick: `?stop=`, the tap, one pick at a time, the picked mark and its name.
4. The card, every state, both placements.
5. Snap for other systems' stations.
6. Double tap.
7. The Stations list in each system's card (after WP23).
8. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check && pnpm live:test` green; `/map/`'s first script at or under 70 KB gzip, Lighthouse no worse than `main`'s, and the PR says what `/map/network.json` (17.7 KB gzip today) grew by.
- [ ] Go tests pin: BART's departures come from its own feed and are `estimated`; VTA's and Muni's are live; a ferry terminal falls back to the timetable, labelled; a silent BART feed gives none; a stale feed marks the view stale; an unknown id is a 404 and `not-found`; the default intervals cost 511 the same requests an hour as before.
- [ ] Unit tests pin: `?stop=` parsing and what is ignored; one pick at a time; the cleaned names; the nearest station by zoom and by the switches (a stop not drawn at this zoom, or of a system that is off, is never chosen); a Caltrain station winning the snap inside its 600 m; each wording (estimated, live, from the timetable, no live times, nothing expected, out of date).
- [ ] Browser tests at 1440×900 and 390×844: a tap on a BART mark opens its card beside the mark and moves nothing else; the card never covers a control, the pane or the sheet, with the mark near each corner of the map; at zoom 13 the map settles on an East Bay station and lets it go when moved away; a double tap over the East Bay from the Bay framing ends on a BART station, picked, at zoom 13 or closer, with the mark and the card in view; a double tap beside a Caltrain station lands on its Area; with BART off its marks can't be picked and a double tap passes them over; with reduced motion nothing animates.
- [ ] With the keyboard alone (after WP23): a system's Stations list opens, a station is picked, focus is on the card, Escape returns it; a screen reader hears the opening line once.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with a card open; the PR shows the screens beside boards 3, 4, 6 and 7 and lists every difference with its reason.
- [ ] Checked on the PR's Pages preview with a mouse, a keyboard and a real phone (the double tap is a touch gesture).
- [ ] `docs/map.md` no longer says only Caltrain stations snap or that other systems' stops do nothing; `docs/handoff/station-cards.md` from the template, with what `/map/network.json` grew by and what the owner still has to confirm.

PR titled "map: a card for any station, by tap, snap or double tap", closing this issue. Don't republish the Design System.
