# Handoff — `live-mark`

The live mark and the sources card, from the Claude Design canvas exported in `docs/design/live-mark/` (its brief: `docs/design/live-dot-brief.md`).

## Shipped
- **Kit:** `LiveMark` (the mark, six states), `Sources` (the label as a button that opens the card) with `SourcesLabel` (the same label as plain text, for HTML), `SourcesCard`. InfoTip's behaviour moved to `packages/ui/src/lib/popover.ts`, which InfoTip and Sources share; it now also stops "below" at the page's `scroll-padding-bottom` (the phone's tab bar). One new keyframe, `ct-signal-run`, in `motion.css`.
- **Kit, changed:** DayPart and SavedTrip take a `live` slot in place of `ageSeconds` and `stale`; DayPart is a `div`, since the card in it holds a list. SavedTrip takes `sourceDetail`. Provenance without `source` prints its sentence alone.
- **App:** `lib/sources.ts` (state, words and rows for each screen, tested), `islands/PageSources.tsx` (the label in the HTML, then the lazy `islands/SourcesLive.tsx`), `lib/timetable-feed.ts` (feed version, fetch date and last day, set at build time in `astro.config.mjs`). On Now (hero, desk board, line at a glance), Station, Plan, Ride, Alerts and every map page.
- **Tests:** `packages/ui/test/livemark.test.tsx`, `sources.test.tsx`; `apps/web/src/lib/sources.test.ts`; `apps/web/e2e/live-sources.spec.ts` (each screen at 390 and 1440 in both themes with the card open, axe, the keyboard, the map's press outside, no script). `SOURCES_SHOTS=<dir>` keeps its pictures; the ones in `docs/handoff/live-mark/card/` are from it, with test data for the live values.

## Stubbed or deferred
- `LiveDot` stays in the kit for one release, drawn with the new mark and used by nothing. Delete the folder and its export after the next Design System sync.
- Traffic on the map has its own line about its source and age, and no row in the card: the design doesn't draw one.

## Deviations from the spec
- **The age is beside the button, not in it or in its description.** The button's own text is the state, and its name is that text and what it opens ("Live. Where this data comes from"; "Live, alerts late. …" when a source is late), so the name always contains what the button shows (WCAG 2.5.3) and no tick is announced. The age is plain text after it in the same pill, which the button's press area and focus ring cover. An earlier version kept the age in the button and held its `aria-label` still while it had focus: a second later the name no longer matched the words, and axe failed it (`label-content-name-mismatch`) whenever a run was slow enough.
- **"Offline" is said only when the device is offline.** When the device is online and the service is out of reach the label says "Last copy · 12 min" and the card "Caltrip's live service can't be reached."
- **The line at a glance and the map don't draw a kept copy**, so there the offline sentence says the timetable places the trains and the rows say when each source was last heard.
- **A fresh feed with nothing about what is on screen** has no state in the design. The label says "Timetable", and the row keeps its age with a sentence saying so.
- **"Checked every 5 min" on Alerts** isn't in any payload and stops being true below three 511 keys, so it is said only while the copy's age fits it.
- **A silent system says "so none are drawn"**, not "no trains": ferries are one of them.
- **A late position on Ride** says "Late: this position is from 5:44:02 PM." The spec's "placed by the timetable until 511 reports again" isn't what Ride does.
- **The card loads after hydration** rather than being in the HTML, for the script budget. It is in the page, hidden, before a rider can press.
- **Over the map the label's 44px reach up over the title**, not 7px below the header's pill, where they covered a station's mark.
- **The desk board's label is centred on its row**; the canvas has it 13px higher than the link beside it.
- Below 460px (was 411px) the map's Systems button says its count alone: the header's longest words got wider.

## Known bugs and rough edges
- A card opened by keyboard focus or hover on the map has no shield: a press on the map closes it and also reaches the map. One opened by a press has it.

## Noticed outside scope
- Nothing filed.
