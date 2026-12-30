# Handoff — `now-wide` thread (WP34, #284)

## Shipped
- From 960px Now is one card in two panes (the trip, the next trains) over the line at a glance at the frame's full width: `apps/web/src/pages/index.astro` (the grid), `islands/SavedTripIsland`, `islands/NowDeskIsland`.
- The board's heading, "After the 122" or "Next trains · San Francisco southbound": `apps/web/src/lib/board-heading.ts`.
- SavedTrip (kit) has no inset, and sets its two times on one row from 520px of its own width.
- The Plan a trip card, its island, inline script and tests are gone. Now's first script: 40.4 KB before, 39.7 KB after (gzip; the limit is 45).
- Tests: `e2e/now-wide.spec.ts`, `packages/ui/test/savedtrip.test.tsx`, and cases in `board.test.ts` and `now-desk.test.tsx`.

| Built | Drawn |
| --- | --- |
| ![Now at 1440](now-wide/home-1440-light.png) | ![Board 1](../design/now-systems/1-Main.png) |

Board 1's region line and chips are WP35's. Also here: [dark](now-wide/home-1440-dark.png), [phone](now-wide/home-390-light.png), [the empty form](now-wide/empty-form-1440.png), [a cancelled train](now-wide/cancelled-1440.png) (test data), [the stops open](now-wide/stops-open-1440.png), [no script](now-wide/no-script-1440.png).

## Deviations from the spec
- **The heading isn't always "After the N" when there is a hero.** The board can list a train that leaves before the hero's and skips the rider's stop: at 6:00 AM, Millbrae to Tamien's hero is the 108 and the board has the 502, 106 and 404 first. There it keeps "Next trains · Millbrae southbound". It does the same when 511 makes the hero later than the next train, and when the hero leaves after the board's three hours end (at night). The rows are as before.
- **The row reserves 580px, not 456.** Measured: 540 with the times on one row, 576 when a long pair's title wraps, 579 stacked. One number keeps the line still for every pair, for about 40px of air under a short one.
- **The wide title is 32px,** as board 1 draws it; the plan named only its weight and tracking.
- **Also fixed:** the saved-trip form's fields were 40px wide, their names unreadable, on a phone and a desktop. The fault was on `main`; the form is now the page's only one.

## Known bugs and rough edges
- **A tip that arrives late still pushes the line down** (accepted in the brief), as do a reminder's note and the last hour's notice (about 13px at 1440).
- Without script the whole day is in the left pane, as the brief asks, so the card's right half is empty.
- Until WP36 merges the strip names three stations; until WP33 merges the `ct-more` links are plain blue links.
