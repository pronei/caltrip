# WP12 Kit and docs leftovers: the stale flag through SavedTrip, sourced kit samples, docs/data.md

Labels: `kit`, `documentation`, `data`, `live`. Branch: `thread/kit-leftovers` from `main`. Agent: any; use the cheapest.

Three small leftovers in one thread instead of three. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/facts.md`, and issues #85, #86 and #96; each has the detail and the file paths.

**Depends on:** nothing. Rebase on `main` before the PR: #95 (layout shift) works in `SavedTripIsland.tsx` too.

## You own

- `packages/ui/src/components/{SavedTrip,DayPart,HeritageLine}/**` (source, README, `preview.html`, tests)
- `packages/ui/src/components/{Legend,AlertCard}/preview.html`
- `apps/web/src/islands/SavedTripIsland.tsx`: the LiveDot only
- `docs/kit.md` › SavedTrip, DayPart, HeritageLine, OfflineBanner; `docs/data.md`
- `docs/handoff/kit-leftovers.md`

## Work (one commit each)

1. **#85, kit.** `stale?: boolean` on `SavedTrip` and `DayPart`, passed through to `LiveDot`, so the service's own flag decides staleness instead of LiveDot's fixed 90 s. README and `preview.html` for both show a fresh and a stale example. A kit test: `ageSeconds` 120 with `stale={false}` does not read "Stale"; with `stale` it does.
2. **#85, app.** `SavedTripIsland` passes `ageSeconds` and `stale` to `SavedTrip` for a live hero and drops its own LiveDot under the card, so the dot is back in the eyebrow. The dot's space is in the eyebrow before live values arrive: Now's layout shift must not rise (Lighthouse CI fails over 0.05; #95 has the current numbers). The scenario build is unchanged.
3. **#85, docs.** `docs/kit.md` › OfflineBanner quotes the copy the component ships: "Offline · timetable saved Tue 22, live times as of 5:57 PM", or "Offline · showing what's saved on this device".
4. **#96.** 
   - `HeritageLine`: the default text is the attributed line the footer already uses ("Caltrain describes its line as the oldest continually operating rail system west of the Mississippi, serving the region since 1863."). Update the README and `docs/kit.md`; if the footer then passes the same string as the default, drop the prop there only if `SiteFooter.astro` is trivially yours to touch, otherwise leave it.
   - `Legend/preview.html`: "Express, 59 min SF–SJ" becomes a sample that states no duration ("Express, fewest stops").
   - `AlertCard/preview.html`: the Holiday Train sample is labelled illustrative or loses its date.
5. **#86.** `docs/data.md`: the `apps/web/src/lib/schedule.ts` paragraph and the `src/live/browser.ts` line say what is true since #70 and #97: fixtures only with `PUBLIC_SCENARIO=1`; otherwise the rider's clock, `services/live` through `PUBLIC_LIVE_URL`, GTFS connections without times, and an opt-in, lazy fixture fallback. Point at `docs/screens.md` › "Live, the clock and offline" rather than repeating it.

## Done when

- [ ] `pnpm build && pnpm check && pnpm ds:build` green; the script gate (`script-size --max 70`) passes and `/` is no larger than on `main` by more than 0.5 KB.
- [ ] Against `pnpm live:dev`: the Now hero's dot sits in the eyebrow, reads fresh at two minutes old while the service says current, and reads stale when the service is stopped.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) of Now (live, stale, scenario) at 390×844 and 1440×900, light and dark, Archivo loaded; the kit cards for SavedTrip, DayPart, HeritageLine, Legend and AlertCard render.
- [ ] No claim in the kit that `docs/facts.md` marks unsourced. Don't republish the Design System; WP6 does it.
- [ ] `docs/handoff/kit-leftovers.md` from the template.

PR titled "kit: stale flag through SavedTrip, sourced samples; docs/data.md", closing this issue and #85 #86 #96.
