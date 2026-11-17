# Handoff — `kit-leftovers` thread (WP12)

## Shipped
- `stale?: boolean` on `SavedTrip` and `DayPart` (`packages/ui/src/components/{SavedTrip,DayPart}`), passed to `LiveDot`; READMEs and `preview.html` show fresh and stale examples; tests in `packages/ui/test/livedot.test.tsx`. `DayPart`'s row keeps the dot's 18px height whether or not the dot is there.
- `apps/web/src/islands/SavedTripIsland.tsx`: a live hero passes `ageSeconds` and the service's `stale` to `SavedTrip`; the dot is back in the eyebrow. The line under the card keeps its provenance words ("Delays from 511." and the replay / cached variants) without a second dot.
- `HeritageLine` default is the attributed line; Legend and AlertCard samples no longer carry the 59 min or the unsourced Holiday Train date.
- `docs/kit.md` (OfflineBanner, HeritageLine) and `docs/data.md` (schedule.ts paragraph, `src/live/browser.ts` line) match what is built.

## Stubbed or deferred
- `SiteFooter.astro` still passes the same string as the new default; it is outside this package's paths, so it was left.

## Deviations from the spec
None.

## Known bugs and rough edges
- Now's layout shift on a dev server is about 0.10 at 390 px and 0.21 at 1440 px both on `main` and here (+0.0006 and +0.0002): it comes from the hero loading, which is #95.

## Noticed outside scope
- `docs/screens.md` › "Live, the clock and offline" still has a "Kit gap" line saying SavedTrip can't pass `stale`; and `docs/facts.md` still says the kit's default text and Legend sample are wrong (the rows for the heritage line and "59 min"). Both are outside this package's paths; see the follow-up issue linked in the PR.
