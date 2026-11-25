# WP19 Map M5: Station states

Labels: `map`, `screen`, `kit`, `live`. Branch: `thread/station-states` from `main`. Agent: Claude (canvas).

You are one thread fixing the Station view. The owner found its schematic rough and its trains wrong. It is redrawn to be clean at every size, and it shows a train only while one is really there, in one of three passing states, each with a banner: **Now arriving** (from 60 seconds before the expected arrival), **At the platform** (until the expected departure), **Now departing** (for 30 seconds after). The timetable alone never puts a train at the platform. Read `CLAUDE.md` (Component rules and Motion), `docs/roadmap.md` › Map rework, `packages/ui/src/components/PlatformPlan/README.md`, `docs/handoff/new-map.md`, and the two documents below. The storyboard is `docs/design/map-rework/shots/07-station-states.jpg`.

- Spec: [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](../superpowers/specs/2026-11-24-map-rework-design.md) › Station, Kit
- Plan: [`docs/superpowers/plans/2026-11-24-map-m5-station-states.md`](../superpowers/plans/2026-11-24-map-m5-station-states.md)

**Depends on:** WP17 merged (the Station view lives in `apps/web/src/baymap/station.tsx`) and WP16 merged (this adds one field beside its changes in `services/live/internal/merge`, and reads its `network` view for the stopped-at rule). The design's table lists only the map; the service change is why WP16 is here too. Runs alongside WP18 and WP20, which own other files.

## You own

- `packages/ui/src/components/PlatformPlan/**`, `packages/ui/test/platformplan.test.tsx`
- `apps/web/src/baymap/station.tsx`, `apps/web/src/baymap/platform.ts` and their tests; the Station view's rules in `apps/web/src/baymap/BayMap.module.css`
- `services/live/internal/merge/{types.go,merge.go,merge_test.go}` for the one new field, and `packages/data/src/live/views.ts` for the same field
- `apps/web/e2e/map-station.spec.ts`
- `docs/map.md` › Station, `docs/kit.md` › PlatformPlan, `docs/handoff/station-states.md`

## Milestones (one commit each, one PR at the end)

1. **A departure carries 511's expected arrival.** Task 1.
2. **The three states of a train at a station.** Task 2.
3. **PlatformPlan redrawn, with the states and the banner.** Task 3.
4. **The Station view shows a train only when one is there.** Task 4.
5. **Browser test, docs, handoff.** Task 5.

## Done when

- [ ] `pnpm build && pnpm check && pnpm ds:build && pnpm live:test` green.
- [ ] A train walks arriving, at the platform, departing and is gone, at the seconds the plan gives, on the page's clock.
- [ ] With only the timetable, or a stale view, there is no train and no banner; the next train on the other track is a dashed outline with "in N min" and says when it is only scheduled.
- [ ] A train 511's position says is stopped here stays "At the platform" past its departure time.
- [ ] The banner's dot pulses (Signal); its words never blink. With reduced motion the dot is still and trains appear in place.
- [ ] A screen reader hears each state once, when it changes.
- [ ] The plan is all vector and crisp at 320, 390 and 720px wide in both themes; screenshots of the kit preview at those widths are in the PR beside the storyboard.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, Archivo loaded, for `/map/palo-alto/platforms/` in each state.
- [ ] `PlatformPlan`'s README and preview show the states and `banners`; the old `boarding` and `departed` names still work.
- [ ] Checked on the PR's Pages preview against the real service: one train watched through at a busy station.
- [ ] `docs/handoff/station-states.md` from the template.

PR titled "map: the Station view shows a train only when one is there", closing this issue. Don't republish the Design System.
