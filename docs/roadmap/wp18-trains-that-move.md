# WP18 Map M4: Trains that move

Labels: `map`, `screen`, `live`. Branch: `thread/trains-that-move` from `main`. Agent: Claude (canvas).

You are one thread putting every system's trains on the new map and making their marks honest. A mark says how fresh and how sure its place is: one ring when a position is reported, a halo that widens as the report ages, a soft-edged dot for a train placed from stop times, a tail as long as the last 30 seconds of travel. Between reports a train moves along its line toward its next stop and stops there; a new report corrects it. Any train can be picked. A station's Area sheet lists the next departures of the systems it connects to. Read `CLAUDE.md` (the Motion paragraph especially), `docs/roadmap.md` › Map rework, `docs/handoff/new-map.md`, `docs/handoff/live-systems.md`, and the two documents below. Open `docs/design/map-rework/mock/marks.html` in a browser: it moves.

- Spec: [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../superpowers/specs/2026-11-24-map-rework-design.md) › Trains: what a mark says, Picking a train, Area
- Plan: [`docs/superpowers/plans/2026-11-24-map-m4-trains-that-move.md`](../superpowers/plans/2026-11-24-map-m4-trains-that-move.md)

**Depends on:** WP16 and WP17 merged, and the live service deployed with WP16 (check `https://caltrip-live.fly.dev/now/network` answers). Runs alongside WP19 and WP20: WP19 owns `apps/web/src/baymap/station.tsx` and `platform.ts`, WP20 owns the `traffic*` files. All three touch `apps/web/src/islands/BayMap.tsx` by a few lines; rebase on `main` before the PR.

## You own

- `apps/web/src/baymap/{moving,along,trainLayers,ConnectionsLive}.*` (new), and `words.ts`, `selection.ts`, `sheets.tsx`, `network.ts`, `server.ts`, `style.ts`, `controller.ts`, `BayMap.module.css` for the changes the plan names
- `apps/web/src/islands/BayMap.tsx`: the live subscriptions
- `apps/web/e2e/map-trains.spec.ts`, `apps/web/e2e/fixtures/{network,connections-millbrae}.json`
- `docs/map.md`, `docs/handoff/trains-that-move.md`

## Milestones (one commit each, one PR at the end)

1. **Where a train is between reports.** Task 1.
2. **Points and stretches along a line.** Task 2.
3. **Halo, tail and ring layers.** Task 3.
4. **Every system's trains in words; pick any of them.** Task 4.
5. **Trains from the network view.** Task 5.
6. **Next departures of connecting systems in the Area sheet.** Task 6.
7. **Browser tests, docs, handoff.** Task 7.

## Done when

- [ ] `pnpm build && pnpm check` green; the map pages' first script still at or under 70 KB gzip.
- [ ] Every switched-on system with live data has marks on its lines; a system whose feed is silent keeps its lines and its row says "No live data right now".
- [ ] A mark never passes its next stop on its own, waits there when its time has passed, and is corrected with a Glide of at most 600 ms.
- [ ] Marks are placed by the page clock that follows the service: a device with a wrong clock shows the same picture.
- [ ] Coming back to a hidden tab, marks are at once where they should be; nothing sweeps and no rings fire.
- [ ] The only thing that loops is the picked train's pulse. With `prefers-reduced-motion: reduce` nothing on the map animates and the picked train says "Following".
- [ ] No DOM node per non-Caltrain train; Caltrain's chips ride their dots.
- [ ] Each system's row and each picked train says where its place came from; the Area sheet's rows say "Live from 511", "Estimated from BART's stop times" or "From the timetable".
- [ ] With the `network` topic missing the page still draws Caltrain from `vehicles`.
- [ ] `apps/web/e2e` passes at both sizes, with 200 marks on the map and no control covered.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, Archivo loaded, for `/map/` and `/map/millbrae/` with marks drawn.
- [ ] Checked on the PR's Pages preview against the real service during service hours: BART and VTA marks present, Millbrae's sheet listing BART, one Caltrain train's place agreeing with its Ride page.
- [ ] `docs/handoff/trains-that-move.md` from the template, with the final value of every start constant.

PR titled "map: every system's trains, moving between reports", closing this issue.
