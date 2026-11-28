# WP21 Map, second pass A: the Bay ring, ferries, and trains on their own lines

Labels: `map`, `screen`, `perf`, `live`. Branch: `thread/map-tidy` from `main`. Agent: any.

You are one thread making four corrections to the new map from the owner's use of it, after first getting `/map/` back inside its performance budget. Read `CLAUDE.md`, `docs/map.md`, `docs/handoff/new-map.md`, `docs/handoff/trains-that-move.md`, and the notes this comes from: [`docs/superpowers/specs/2026-11-27-map-second-pass-notes.md`](../superpowers/specs/2026-11-27-map-second-pass-notes.md) › notes 2, 4 and 7. The notes are the design; where this brief gives a value, it is the one to build.

**Depends on:** nothing. WP22 runs alongside and owns the stop layers in `style.ts` and `labels.ts`; you own the camera, the train layers and the shortcut control.

## What to build

1. **`/map/` inside its budget (#200), first.** Lighthouse on the preview reads about 50 s of blocking time and 93 KB of script on the wire since the moving trains landed. Find where the time goes under CPU throttle (the frame loop in `baymap/trainLayers.ts` is the suspect) and what pushed the wire size past 70 KB, and fix both before adding anything. Nothing that follows may reopen it.
2. **Bay is the ring of the Bay; Line is retired (note 7).**
   - Three shortcuts: Bay, Area, Station. `/map/#line` still opens the map, on Bay. The `Shortcut` type loses `line`.
   - The ring is a box, lon −122.52 to −121.85, lat 37.30 to 37.86 (start values, one named constant): San Francisco, the Peninsula, San Jose, and the East Bay up to Oakland. Gilroy, Antioch, Pittsburg and Richmond are outside it.
   - Bay frames the lines of every switched-on system, clipped to the ring. Caltrain alone is San Francisco to San Jose; with BART on it takes in Oakland and Hayward; VTA alone is San Jose. With nothing on, the whole ring.
   - Each system's extent inside the ring is worked out at build time and passed to the island, so the first-paint preview and the map agree before the network file loads.
   - While the camera sits at the Bay framing, switching a system re-frames with a Glide. Once the rider has moved the map, switches leave the camera alone.
   - The map's outer bounds don't change: Gilroy and Antioch are a drag away.
   - On an upright phone the Bay framing starts turned 40° today. With the East Bay in frame, check that turn by eye at 390×844 with the default systems and with Caltrain alone, and keep, reduce or drop it; say which in the handoff.
   - The kit's `SegmentedControl` links variant learns to show no selection (#186), since the control now has three items and none is selected once the map moves.
3. **Ferries are live (note 4).** A daytime recording (`record-feeds` run 46075338589, 2026-11-27) found up to 6 ferries with positions and 14 with predictions, every id matching the network file. Change the service's default from `ferry=none` to `ferry=reported`. Replace `services/live/testdata/bay/` with that run's trimmed polls (its `bay-recording` artifact is kept for 14 days; if it has gone, run the workflow again in the daytime), keeping the replay inside its size limit. The Ferries switch stays off at first. Update the tests and `docs/handoff/live-systems-measurement.md` with the daytime figures.
4. **With one system on, its trains ride their own lines (note 2).** Today the lines sit side by side but the dots stay on the shared centreline. A dot, its halo and its tail are drawn at their line's offset and in the line's own colour while one system is on. When a rider goes to one system, the lines part and the dots Glide to their lines in the same movement; back to several, they Glide back. Reduced motion: drawn in place. The tap target follows the dot.
5. **The flaky picked-ring test (#199)** is in the code you are changing: make it deterministic.

## You own

- `apps/web/src/baymap/{camera,trainLayers,moving,along,systems,server,controller,chips}.ts` and their tests, the shortcut control and framing logic in `apps/web/src/islands/BayMap.tsx`, `apps/web/src/baymap/Preview.tsx`, the vehicle paint in `style.ts`
- `packages/ui/src/components/SegmentedControl/**` and its test
- `services/live/cmd/live/main.go` (the one default), `services/live/testdata/bay/**`, the tests that read it
- `apps/web/e2e/**`
- `docs/map.md`, `docs/handoff/live-systems-measurement.md`, `docs/handoff/map-tidy.md`

## Milestones (one commit each, one PR at the end)

1. `/map/` back inside the Lighthouse budget.
2. SegmentedControl with no selection (kit, with README and preview).
3. The ring: Bay's framing, Line retired, re-framing on a switch.
4. Ferries reported; the daytime replay.
5. Dots on their own lines with one system on.
6. Browser tests, docs, handoff.

## Done when

- [ ] `lighthouse / preview` is green on this PR for `/map/`, and `pnpm build && pnpm check && pnpm ds:build && pnpm live:test` are green.
- [ ] Unit tests pin the ring: Gilroy, Antioch and Richmond are outside every Bay framing at 1440×900 and 390×844; San Francisco and San Jose Diridon are inside with Caltrain alone; Oakland and Hayward are inside once BART is on; every Bay framing is at zoom 8 or closer.
- [ ] `/map/#line` opens on Bay; no code or copy says "Line" as a shortcut.
- [ ] Switching a system at the Bay framing re-frames; after a drag it doesn't.
- [ ] `pnpm live:dev` (replay) serves ferries in `/now/network`; with the Ferries switch on they are on the map; off at first.
- [ ] With only BART on, every train dot lies on its own coloured line (a browser test measures the distance from each dot to its line's drawn offset), and the move to and from one system is one Glide; with reduced motion, none.
- [ ] `apps/web/e2e` passes ten times in a row on the phone project (#199).
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, Archivo loaded, for `/map/` with the default systems, Caltrain alone and BART alone.
- [ ] Checked on the PR's Pages preview. After the owner merges and the service deploys, production's `/now/network` shows ferries by day; say what you saw in a comment.
- [ ] `docs/handoff/map-tidy.md` from the template.

PR titled "map: the Bay ring, live ferries, trains on their own lines", closing this issue, #200, #186 and #199. Don't republish the Design System.
