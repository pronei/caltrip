# WP25 Map: a card for any station, by tap, snap or double tap

Labels: `map`, `screen`, `live`, `data`, `a11y`. Branch: `thread/station-cards` from `main`. Agent: any; the service's view and the pick rules both want care.

You are one thread making every other system's station on the map something a rider can pick. Today only Caltrain's stations answer: a tap goes to the station's Area, and only they snap. BART's, VTA's, Muni's, the ferries' and regional rail's stops are drawn and do nothing. The owner wants a card beside the station's mark with its next departures, picked by a tap, by the map settling on it when close in, or by a double tap that goes to the closest station. Read `CLAUDE.md` (Component rules, Motion, Data honesty, the `services/live` paragraph), `docs/map.md` (Pages and shortcuts, What shows at each zoom, Picking a train, The sheet), `docs/live-service.md`, `docs/handoff/live-systems.md`, `docs/handoff/muni-refine.md`, `docs/design/README.md`, and the design: [`docs/design/station-card/`](../design/station-card/README.md), its boards and board 5, the spec, **with the phone as the owner changed it on 2026-12-07**: [`docs/superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md`](../superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md) › note 2. Where that note and boards 5 to 7 disagree about a screen under 900px, the note wins.

**Depends on:** WP22 (#203) and WP23 (#204, PR #237) are merged, and so is #244, which built the stations list milestone 8 uses. WP24 (#205) adds the train card this one is the sibling of: if it is merged, share its shell rather than keep a second copy. WP24 also touches `controller.ts` and `islands/BayMap.tsx`, as do WP26 (#236, which moves the stations list into its system's card) and WP27 (#247, the phone's sheet: its drag and its Systems button), so rebase on `main` before the PR. The seam with WP26 is `SystemStations`'s `onStop` prop: you change what it does, WP26 where the list is drawn.

**What the owner decided.** On 2026-12-01: a card beside the mark with the pane left alone, next departures and no route to Caltrain, tap or snap, a double tap that goes to the closest station and picks it, and look A (the board). On 2026-12-06 the spec board's six proposed lines were confirmed. On 2026-12-07 two of them changed, for the phone only: **under 900px the card is in the bottom sheet, with a Back that returns the map to the view before the pick**, and so the sheet rises to show the card where the board lowered it to its peek. Still as confirmed: one pick at a time; the pick in the address as `?stop=`; the stations list as the keyboard's way in; the new view in the live service. Nothing is left for the owner before this starts.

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
5. **The card** (`apps/web/src/baymap/StationCard.tsx`), to boards 1, 3 and 4 and the spec from 900px; under 900px as written below (boards 6 and 7 drew it floating, which the owner changed).
   - Head: the system's tile and glyph, the name (the feed's, without a trailing "BART" or "Station"; one tested function), the system and how many lines stop here, a real close button with a 44px target. The count is the station's own lines in the page's network (`PageStation.on`, since #244); nothing is added to `/map/network.json` for it.
   - Rows: the next four in time order, three under 900px. Destination; the line's own colour as a swatch with the line's name beside it; TimeDisplay; "in 4 min", never negative, "now" at zero.
   - The source line, in the service's words: "Estimated from BART's stop times", "Live from 511", "From the timetable. No live times right now."
   - Without rows: "No live times right now" for a silent system, "Nothing expected in the next hour" for a live and empty one, "Live times are out of date" for a stale one, and a two-row Skeleton until the view comes.
   - Where it sits, from 900px: right of the mark, 32px from its centre and centred on it; flipped left where it would reach the controls or the pane; slid to stay between the header and the shortcuts. It follows its mark as the map moves, and is hidden while the mark is off the visible map.
   - **Where it sits, under 900px: in the bottom sheet**, at the top of its body, where a picked train's card goes (`pane/Picked.tsx` is its neighbour; a train's card and a station's never show together). The same head, rows (three), source line and empty states; none of the floating card's placement. A pick with the sheet at peek raises it to half; at half or full the sheet stays and its body scrolls to the card. At peek the glance (`pane/Glance.tsx`) is the station's two lines: its name and system, then its next departure with its time, minutes and source word. The camera Glides so the picked mark is inside the map left above the sheet.
   - **Back, under 900px.** The head has a real Back button, "Back to the map as it was", 44px, before the name; Close stays at the right. Back closes the card, Glides the camera to the centre, zoom and bearing it had before the pick (its length from the distance), and returns the sheet to the height it had. Close closes the card and leaves the camera and the sheet where they are. The view to go back to is taken when a pick is made with nothing picked, and kept while one station is picked after another, so Back leaves the whole run of picks where it began; it is dropped when the card closes. Never stored.
   - **The phone's own Back does the same.** Under 900px a pick made with nothing picked adds one history entry (`history.pushState`, the address carrying `?stop=`), and a later pick replaces it; `popstate` to the entry before does what the Back button does, and the Back button itself calls `history.back()` when that entry is there (and falls back to closing in place when the page was opened at a `?stop=` address, where there is nothing to go back to: then it is hidden and Close is the one way out). From 900px every address change stays `replaceState`, as now.
   - Closing: the button, Escape, a tap on the empty map, picking something else; and under 900px, Back.
   - Screen readers: a group labelled "MacArthur, BART station"; one polite status when it opens ("MacArthur, BART station. Next: Yellow line to Antioch, 5:59 PM, in 2 minutes. Estimated from BART's stop times."); later changes to the times aren't announced.
   - Motion: Arrive from the mark's side (8px and opacity, 220 ms), Depart in 165 ms; figures swap at once and travel at most 8px; reduced motion, no travel.
   - Its code and the view's client load with the map's lazy chunk; the stream is open only while a card is.
6. **Snap.** `snapTarget` stays Caltrain-first: a Caltrain station inside its own 600 m wins and goes to its Area as today. Otherwise, at zoom 12.5 or closer, a move that ends with a drawn station of a switched-on system within 600 m of the centre picks the nearest. A pick the snap made is let go when a move leaves its range; a pick made by a tap, the list or a double tap stays until it is closed.
7. **Double tap.** The map library's own double-tap zoom is switched off (`doubleClickZoom`). A double tap, or a double click, goes to the drawn station of a switched-on system closest to the point: the camera Glides to at least zoom 13 with the mark and its card inside the visible map, its length from the distance (`brakeZoom`), and the station is picked. On a Caltrain station it does what a tap does. Pinch, the wheel, the zoom buttons and the keyboard are unchanged, so nothing depends on the gesture (WCAG 2.5.7).
8. **The keyboard's way in.** The stations list #244 built (`pane/SystemStations.tsx`: with one system on that isn't Caltrain, its stations by line, each a button that calls `onStop` and today only brings the stop to the middle of the map). Make `onStop` pick the station: `aria-pressed` on the picked one, the camera moving as a double tap does, focus on the card; Escape or Close returns focus to the button. The stop lists are already in `/map/network.json` (`PageLine.stops`), so no new file. A system that is on beside others has no list: the status line under the cards says how to see one system alone, and that is its keyboard's way in. WP26 (#236) moves this list into the system's card and changes nothing about `onStop`.

## You own

- `services/live/internal/netview/` (the new view, its diff, its types and tests), the routes in `internal/server/http.go`, `README.md` › Payloads
- `packages/data/src/live/**` for the type, the topic and the client
- `apps/web/src/baymap/{StationCard,stops}.*` (new), `selection.ts` (the `?stop` pick, the phone's history entry), `camera.ts` (the snap for other systems, the double tap's framing, the view to go back to), `controller.ts` (tap, double tap, snap, the picked mark), `words.ts` (names, the status line, the source words), `pane/Glance.tsx` (the station's two lines), `bay.tsx` and `area.tsx` (the card's place in the sheet), `BayMap.module.css` for the card and the mark, `apps/web/src/islands/BayMap.tsx` (the pick, the sheet's height on a pick, `popstate`), and their tests
- For milestone 8, `pane/SystemStations.tsx`: what a stop's button does and its `aria-pressed`, not where the list is drawn
- `apps/web/e2e/map-stop-pick.spec.ts` (new)
- `docs/map.md`, `docs/live-service.md`, `docs/handoff/station-cards.md`

## Milestones (one commit each, one PR at the end)

1. The `stop` view in the service, with tests on the replay.
2. The view on the page: type, topic, fallback.
3. The pick: `?stop=`, the tap, one pick at a time, the picked mark and its name.
4. The card, every state, beside the mark from 900px.
5. The card in the sheet under 900px: the glance, the sheet's height, Back and the history entry.
6. Snap for other systems' stations.
7. Double tap.
8. The stations list picks.
9. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check && pnpm live:test` green; `/map/`'s first script at or under 70 KB gzip, Lighthouse no worse than `main`'s, and `/map/network.json` (21.4 KB gzip since #244) no larger.
- [ ] Go tests pin: BART's departures come from its own feed and are `estimated`; VTA's and Muni's are live; a ferry terminal falls back to the timetable, labelled; a silent BART feed gives none; a stale feed marks the view stale; an unknown id is a 404 and `not-found`; the default intervals cost 511 the same requests an hour as before.
- [ ] Unit tests pin: `?stop=` parsing and what is ignored; one pick at a time; the cleaned names; the nearest station by zoom and by the switches (a stop not drawn at this zoom, or of a system that is off, is never chosen); a Caltrain station winning the snap inside its 600 m; each wording (estimated, live, from the timetable, no live times, nothing expected, out of date).
- [ ] Browser tests at 1440×900: a tap on a BART mark opens its card beside the mark and moves nothing else; the card never covers a control or the pane, with the mark near each corner of the map.
- [ ] Browser tests at 390×844: a tap on a BART mark with the sheet at peek raises it to half with the station's card at the top of its body and the mark in the map above the sheet; at peek the glance is the station's two lines; Back returns the camera's centre, zoom and bearing and the sheet's height to what they were, and so does the browser's Back, which doesn't leave `/map/`; Close leaves both where they are; a second station picked from the first, then Back, returns to the view before the first; a page opened at `?stop=bart:…` shows the card with no Back; a picked train and a picked station never show together.
- [ ] Browser tests at both sizes: at zoom 13 the map settles on an East Bay station and lets it go when moved away; a double tap over the East Bay from the Bay framing ends on a BART station, picked, at zoom 13 or closer, with the mark and the card in view; a double tap beside a Caltrain station lands on its Area; with BART off its marks can't be picked and a double tap passes them over; with reduced motion nothing animates.
- [ ] With the keyboard alone: with one system on, a station in its list is picked, focus is on the card, Escape returns it; a screen reader hears the opening line once.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with a card open; the PR shows the desktop beside boards 3 and 4 and lists every difference with its reason, and shows the phone's sheet at peek and half in both themes (boards 6 and 7 are no longer its design).
- [ ] Checked on the PR's Pages preview with a mouse, a keyboard and a real phone (the double tap is a touch gesture).
- [ ] `docs/map.md` no longer says only Caltrain stations snap or that other systems' stops do nothing; `docs/map.md` › Pages and shortcuts says where Back no longer leaves the map; `docs/handoff/station-cards.md` from the template, with the phone's card as built.

PR titled "map: a card for any station, by tap, snap or double tap", closing this issue. Don't republish the Design System.
