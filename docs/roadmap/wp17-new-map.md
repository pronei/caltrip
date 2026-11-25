# WP17 Map M3: The new map

Labels: `map`, `screen`, `kit`, `a11y`. Branch: `thread/new-map` from `main`. Agent: Claude (canvas).

You are one thread rebuilding the map page. Today's map has three locked views and no gestures. The new one is a free map of the Bay: drag, pinch or wheel, turn with two fingers (never tilt), with Caltrain, BART, VTA light rail and Muni Metro drawn as lines, ferries and regional rail a switch away, Line, Area and Station as shortcuts, a snap to a station when a rider zooms in on one, connection marks on stations, and a train that can be picked and followed. Caltrain's trains stay live exactly as today; the other systems' trains arrive in WP18. Read `CLAUDE.md`, `docs/roadmap.md` › Map rework, `docs/map.md`, `docs/handoff/map-whole.md`, `docs/handoff/line-glance.md`, and the two documents below. Look at the mockups in `docs/design/map-rework/shots/` before you write anything.

- Spec: [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../superpowers/specs/2026-11-24-map-rework-design.md) › Views and the camera, Systems, What shows at each zoom, Stations, Picking a train, Area, Kit
- Plan: [`docs/superpowers/plans/2026-11-24-map-m3-new-map.md`](../superpowers/plans/2026-11-24-map-m3-new-map.md)

**Depends on:** WP15 merged (the network file and the Bay tiles). Runs alongside WP16, which owns `services/live` and `packages/data/src/live`; this package reads the `vehicles` topic as it is today and changes nothing in the service.

**The side pane's look:** `docs/design/map-pane-brief.md` is with Claude Design. If its answer is on this issue when you reach Task 9, build to it; if not, the mockup's layout is the default and the answer becomes a follow-up.

## You own

- `apps/web/src/baymap/**` (new), `apps/web/src/islands/BayMap.tsx` (new)
- `apps/web/src/pages/map/**`
- `apps/web/src/map/**` for deleting what the new map replaces; the data helpers other pages import (`timetable.ts`, `model.ts`, `server.ts`, `corridor.ts`, `connections.ts`, `geo.ts`, `format.ts`, `plans.ts`, `tiles.ts`, `vehicles.ts`, `data/`) stay
- `apps/web/src/islands/LiveMap.tsx` (deleted)
- `apps/web/e2e/**`, and the `e2e` job's build step in `.github/workflows/ci.yml`
- One link each in `apps/web/src/pages/ride/[train].astro` and the Now hero, and the map-data line in `apps/web/src/pages/sw.js.ts`
- `packages/ui/src/tokens/tokens.json` (the five `system-*` colours), `packages/ui/src/components/{ConnectionMark,TrainMark,MarkKey,SystemRow}/**`, `packages/ui/src/index.ts`, `packages/ui/test/**` for those
- `docs/map.md`, `docs/kit.md`, `docs/handoff/new-map.md`

## Milestones (one commit each, one PR at the end)

1. **System colours.** Task 1.
2. **ConnectionMark, TrainMark and MarkKey.** Task 2.
3. **SystemRow.** Task 3.
4. **Framings, zoom bands, the snap rule and system switches.** Task 4.
5. **The network for the page.** Task 5.
6. **The style.** Task 6.
7. **Station names and connection marks by zoom.** Task 7.
8. **Picking a train, and trains in words.** Task 8.
9. **The sheet.** Task 9.
10. **The controller.** Task 10.
11. **The island, the page, the preview.** Task 11.
12. **Browser tests.** Task 12.
13. **Retire the old map; docs and handoff.** Task 13.

## Done when

- [ ] `pnpm build && pnpm check && pnpm ds:build` green; the map pages' first script at or under 70 KB gzip; Lighthouse holds LCP ≤ 2 s and CLS ≤ 0.05 on `/map/`.
- [ ] The map pans, zooms between 8 and 15 and turns; it never tilts. The compass returns to the starting bearing on phone and desktop.
- [ ] `/map` opens on San Francisco to San Jose, without Gilroy; ferries and regional rail are off; the choice of systems survives a reload and is not in the address.
- [ ] With one system on, its lines take the agency's colours side by side with their names; with two or more, one colour per system.
- [ ] Zooming in on a Caltrain station snaps to it and the address becomes `/map/<station>/`; moving away releases it. Shortcuts are links that work without script.
- [ ] A station that connects to other rail or ferry systems carries one arc per system and names them; Express stops say "Express" in words in the list; the train key and the station key are separate.
- [ ] A train can be picked by tap, from the visible "Trains now" list, or by `/map/?train=<n>` from Ride and Now; a train that isn't running says so.
- [ ] Without WebGL or tiles the preview and lists stay, with a line saying why. Without script the page is still the lists and links.
- [ ] `apps/web/e2e` passes at 1440×900 and 390×844: no control covered or overlapping in any state, and the free-map tests in the plan.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at both sizes, light and dark, Archivo loaded, for `/map/`, `/map/palo-alto/` and `/map/palo-alto/platforms/`.
- [ ] The four new kit components each have a README and a preview, in their own commits; system colours are 3:1 against land and water in both themes.
- [ ] The old controller, tiers and collision code are gone; `docs/map.md` describes the new map.
- [ ] `docs/handoff/new-map.md` from the template, with the final value of every start constant; the change checked on the PR's Pages preview on a phone-sized and a desktop window.

PR titled "map: a free map of the Bay, with every system as lines", closing this issue, and #162 and #165 where it replaced what they describe. Don't republish the Design System; the release check does it once.
