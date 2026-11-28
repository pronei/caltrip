# Handoff — `map-tidy` thread (WP21, #202)

The map's second pass A: `/map/` back inside its budget first, then the Bay ring, live ferries, and trains on their own lines with one system on. PR "map: the Bay ring, live ferries, trains on their own lines" closes #202, #200, #186 and #199. Screenshots (the defaults, Caltrain alone, BART alone and Millbrae, at 1440×900 and 390×844, light and dark, each axe-clean with Archivo loaded) are in [`map-tidy/`](map-tidy/).

## Shipped

- **The budget (#200), `apps/web/src/baymap/trainLayers.ts`.** Each train redraw repaints the whole map. Without a GPU (a cheap phone, Lighthouse's Chrome) that is a long task, and since #197 one came every ~0.6 s, so Lighthouse never found the 5 quiet seconds that end its blocking window (TTI 63 s, TBT 49–55 s on the preview).
  - Frames are paced by each system's top speed in service (`TOP_SPEED`: Caltrain, BART and regional rail 36 m/s, VTA 25, Muni 23, ferries 20). In the Nov 26 fixture a VTA train due at its stop in 13 s ran at 78 m/s and set the pace for all 122 marks.
  - A redraw waits for the fastest mark to move `STEP_PX` 1 px (`FAR_STEP_PX` 2 px in the far band), up to `MAX_FRAME_MS` 10 s. `GAP_MS` is twice that, so a quiet Bay's frames aren't jumps.
  - A correction under one step snaps instead of gliding, so the timetable's re-set every 15 s no longer animates.
  - Measured on the e2e build at 4× CPU on a 412 px phone with Nov 26's 122 trains: 66 repaints in 40 s became 23 in 60 s, and `setData` every ~0.85 s became every 6–9 s.
  - On the preview (CI's Lighthouse, 15aa383): `/map/` TBT 12.7 s (pre-#197 level), LCP 1.11 s, score 64.
- **LCP, `apps/web/src/baymap/BayMap.module.css`.** The pane's title is the page's LCP. The kit's Sheet Arrives (fades in) on mount, so the title only counted once visible, after the island's 30-odd script requests had begun, and Lighthouse's simulation charged them to LCP (2.07–2.15 s). The map's persistent pane is simply there at first paint now: observed LCP is first paint, 100 ms (was 380 ms).
- **#199, `trainLayers.ts` › `set()`.** It reschedules the frame timer. A pick's Signal pulse waited for the pending frame wait (up to 1 s then, 10 s now), which is why the radius read the same twice 400 ms apart. A unit test pins it.
- **SegmentedControl (#186), `packages/ui/src/components/SegmentedControl/`.** `active: -1` (or any index outside the items) is no selection: no thumb, no `aria-current`. README, preview (a third row) and a first test file. The map drops its `.noneSelected` rule.
- **The ring, `apps/web/src/baymap/camera.ts`, `server.ts`, `Preview.tsx`, `BayMapPage.astro`, `islands/BayMap.tsx`.**
  - `RING`; `ringExtents` (each system's lines clipped to the ring, as a hull, at build time, passed as the island's `extents`); `bayPoints` and `bayFraming`. The preview frames the same points.
  - `Shortcut` loses `line`. `/map/#line` opens Bay and drops the hash.
  - `followBayRef`: switching a system re-frames with a Glide until the rider moves the map.
- **Ferries, `services/live/internal/netview/types.go` › `DefaultPositions`.** `ferry=reported`. `services/live/testdata/bay/` is the daytime recording's first six polls (1.3 MB, under 1.5 MB). Daytime figures are in `live-systems-measurement.md` › The daytime recording.
- **One system on, `trainLayers.ts` › `partedAt`, `offsetPoint`; `controller.ts` › `glidePart`; `style.ts` › `lineOffsetAt`.** The lines part and the dots, halos, rings and tails ride out to them in one Glide. A mark carries its line's colour while one system is on.
- **Tests.**
  - Unit: frame pacing, snapping, `GAP_MS`, the pulse start, offsets and colours; the ring (Gilroy, Antioch, Pittsburg, Richmond out; SF, Diridon, Oakland, Hayward in; zoom ≥ 8); the kit's no-selection.
  - Browser (`map-free.spec.ts`, `map-trains.spec.ts`): the ring and re-framing, `#line`, ferries off at first and drawn when on (`e2e/fixtures/ferries.json`, the recording's 4 placed ferries moved to the fixture's moment), every BART dot within 1.5 px of its line's drawn offset and in its colour, the parting as one Glide frame by frame and none under reduced motion, and axe with screenshots for each setting.

## Stubbed or deferred

- **The shortcut control's look.** It is built in today's kit look with three items and no thumb when none is selected (owner, 2026-11-28: build now, restyle later). `docs/design/map-pane-brief.md` §7 asks Claude Design to redraw it, and WP23 builds that answer.
- **Caltrain in the daytime replay.** Caltrain ran its holiday-modified timetable on Nov 27, and the merge places none of its 7 reported trains (#208). Until #208, a devbox replay draws Caltrain from the timetable, labelled so. `TestNetworkTopicPublished` requires every other system and Caltrain's row, naming #208. A recording on an ordinary weekday would give the replay Caltrain too.

## Deviations from the spec

- **Phone turn −20°, from −40°.** Measured with the East Bay in frame: at −40° Richmond is inside the frame with every system on, and at 0° whenever BART is on. −20° frames the defaults closest. Checked by eye at 390×844 with the defaults and with Caltrain alone.
- **"With nothing on, the whole ring"** frames every system's lines in the ring, not the box's corners. Turned on a phone, the corners widen the fit and take in Richmond and Gilroy.
- **"Richmond outside every Bay framing"** holds for the framed area at both sizes, and off screen altogether on a desktop. On a phone, Richmond can sit under the header's chips (y 47–133 px), above the frame.
- **The default lives in `internal/netview/types.go`,** not `cmd/live/main.go` as the brief says. `main.go` only reads `SYSTEM_POSITIONS` over it; its comment is updated.
- **The parting's length is `brake` of the widest line's distance** (about 180 ms for BART's 12.5 px), per "length follows distance". The camera's re-framing Glide runs at the same time at its own length.
- **The pane doesn't Arrive on first paint.** The kit's Sheet Arrives on mount; the map's pane is persistent and part of the page, and the fade held LCP back.

## Known bugs and rough edges

- **`/map/`'s "script on the wire" in Lighthouse is noisy.** Over HTTP/3 some runs count most chunks as 0 bytes (38 KB against 98 KB for the same build), and MapLibre always reads 0. The real figure is about 41 script requests, of which ~30 are ~1 KB shared kit chunks, mostly headers. `/map/` has no wire assertion, and `pnpm check` holds the first script at 63.0 KB gzip at most. Merging small chunks (Rollup's `experimentalMinChunkSize`) would cut it site-wide, but it is `astro.config.mjs`'s, outside these paths.
- **Muni-area labels clip at the phone's left edge** in the defaults' Bay framing (San Francisco sits near it). Stop and name prominence by zoom is WP22's (#203).

## Noticed outside scope

- #208: Caltrain's own trains aren't placed on a holiday-modified day (Nov 27, Dec 24, Jan 27), in `services/live/internal/merge`.
- The kit's Sheet always Arrives on mount, including server-rendered first paint, so any page whose LCP is a sheet's text waits for the fade. The map works round it in its own CSS; a `Sheet` prop for "present at first paint" would be the kit's fix.
