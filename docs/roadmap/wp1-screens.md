# WP1 Screens, whole: kit components, deviations, late night, every station pair

Labels: `pass-3`, `screen`, `kit`, `data`. Branch: `thread/screens-whole` from `main`. Agent: Claude Code (the canvas comparison needs it).

You are one thread doing what `docs/threads.md` planned as tasks 2.2, 2.3 and 2.4, plus #62 and the kit prop gaps. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/kit.md`, `docs/screens.md`, `docs/data.md`, `apps/web/src/stubs/README.md` and issues #22, #23, #27, #29, #62. The acceptance lists for 2.2, 2.3 and 2.4 in `docs/threads.md` apply, except where this issue says otherwise.

**Depends on:** #63 merged (data unification). D2 and D3 are decided; the answers are in milestones 1 and 6.

## You own

- `apps/web/**` except `apps/web/src/map/**`, `apps/web/src/pages/map/**`, `apps/web/src/islands/LiveMap*`, `apps/web/public/_headers`, `apps/web/wrangler.*`
- `packages/ui/src/components/**` except `PlatformPlan` and `Sheet`
- `packages/data/src/{gtfs,fixtures}/**`, `packages/data/src/{index,types,time}.ts` and their tests
- `docs/kit.md`, `docs/screens.md`, `docs/data.md`, `docs/handoff/screens.md`, `docs/adr/0002-island-runtime.md`

## Milestones (one commit each, one PR at the end)

1. **Island runtime (D2).** Measure script per page (gzip and brotli, framework against app code) and write `docs/adr/0002-island-runtime.md` with the options. Owner decision (2026-11-10): the current size is fine for now, so don't switch runtime; stay on React and don't let any page grow by more than 2 KB against `main`. WP5 revisits the budget.
2. **Kit props the screens need**, each with README and `preview.html` updated:
   - TabBar: a `responsive` mode (bottom bar on phones, top nav from 960px, in CSS) and a Map destination; the badge uses kit tokens.
   - SavedTrip: `href`s so the hero works before hydration; a pressed "reminded" state.
   - DepartureRow: a "track soon" state.
   - AlertCard: a dated line ("Through Dec 31").
   - Search: form `action` and `name` so it works without script. No `<form action>` function form; a string URL only.
   - ConnectionCard: an explicit LogoWell abbreviation.
3. **Stub swap.** Replace all 26 stubs in `apps/web/src/stubs` with `@caltrip/ui` and delete the folder.
4. **Deviations.** Fix #22, #23, #27 and #29, comparing each with its board on the canvas (https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X).
5. **Late night.** Last and first departure queries in `packages/data/src/gtfs`, tested across midnight, weekends, holidays and DST; the Now hero takeover from `docs/screens.md` › Late night; the moment injectable for screenshots.
6. **Every pair and the weekend (#62, D3).** Plan, Now and Timetable work for any station pair and for weekends, with the schedule JSON still out of island bundles. Owner decision (2026-11-11): the build writes one static file per origin station (31 files, e.g. `/schedule/san-francisco.json`), each holding that station's trains with their onward stops and times, grouped by service day, plus fares from that station and the feed version. The HTML still renders the default trip and works with JavaScript off; an island fetches the origin's file when the rider picks another pair and filters by destination. Weekend timetable rows render at build time. Every time stays labelled as schedule. Record each file's size (raw and gzip) in the PR; if one is over about 30 KB gzip, say so and propose a split.
7. **Specs.** Edit `docs/kit.md`, `docs/screens.md` and `docs/data.md` to match what you built, fold what is still true from `docs/handoff/screens.md` into them, and delete that handoff.

## Done when

- [ ] `apps/web/src/stubs` is gone and nothing imports a stub.
- [ ] #22, #23, #27, #29 fixed, with before and after screenshots.
- [ ] Late-night screenshots at 23:30, 00:45 and 04:30 PT.
- [ ] A pair other than SF → Palo Alto, and a weekend timetable, shown in screenshots; every time labelled as schedule.
- [ ] Script per page recorded against the 70 KB budget. If a page is still over, say by how much and why.
- [ ] `pnpm build && pnpm check && pnpm ds:build` green.
- [ ] Playwright and `@axe-core/playwright` (WCAG 2.2 A/AA) clean at 390×844 and 1440×900, light and dark, on every non-map route, run once at the end.
- [ ] `docs/handoff/screens-whole.md` from the template.

Don't republish the Design System; WP6 does that. Anything left inside your paths that takes under an hour, do it. PR titled "screens: kit components, deviations, late night, every pair", closing this issue and #62 #22 #23 #27 #29.
