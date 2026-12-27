# Plan (`/plan`)

Shared rules: [`../screens.md`](../screens.md). Code: `islands/PlanIsland.tsx`, `PlanDetail.tsx`, `lib/plan.ts`, `components/StationBar.tsx`.

Top to bottom: the Cadence strip ("4 trains, 5 to 23 min apart", with an InfoTip key), the station bar, then "Leaving now" with one fare line for every train ("$8.50 with Clipper · tap on at San Francisco, tap off at Palo Alto") and the next five trains as duration bars on one shared time axis.

- **The station bar** is shared with Timetable: two StationPickers and a swap. Picking the other end's station swaps them, and its row says so. The server draws closed fields for readers with script and native selects in a GET form for those without, each hidden from the other from first paint.
- **`?from=` and `?to=`:** both set the pair. One alone replaces that end of the saved trip (else the default pair); the other end moves over if they would match. An unknown station counts as absent.
- Axis labels that would come within 6px of the last one are hidden.

- **Another day's trains**, listed because today has none, say so above the list.
- **Fastest only** hides Local rows. On a day with no Express or Limited it is off: "Weekend trains are all Local." When only the listed trains have none: "None of these trains is an Express or a Limited.", with Show all trains.
- "Later trains in the timetable" carries the pair, before hydration too (an inline script points it at the address's). With no list, that link and the line about live delays go.

## A row

A native `<details name="plan-option">`, all closed on load. It reads: service, number, departs, arrives, duration, status. The status slot is there before 511 says anything. A cancelled train stays, struck through, and is never "first to arrive". **Nothing is re-sorted.**

**An open row** shows only what is true of that train, in this order:

1. **Where it is now**, only when 511 says: "2 stops away", or "Left Millbrae" after the rider's stop. It counts stops 511 reported left, never those marked departed from the timetable. One trip stream at a time, closed with the row.
2. **How it compares**, only where true: "First to arrive", or "Leaves 6 min later than the 513, arrives 11 min earlier", plus "(with delays from 511)" whenever a delay decided it.
3. Where it runs from and to.
4. Its stops between the two stations, "6 stops · skips 7".
5. Alerts naming the train or either station; nothing when there are none.
6. "Ride the 526", where a ride page exists and it isn't cancelled.

Never shown: tracks or platforms (511 publishes none), crowding, bike cars.

## Live

- One stream, the origin's station view, covers every row. A late train stays until it leaves (up to an hour, `LATE_SLACK` in `lib/board.ts`); one 511 says has departed goes at once; with no live view it goes at its scheduled time.
- If focus was in a row that goes, it moves to the next row and one status line says why.
- The live label and one Provenance line sit under the list. The card's rows: delays and expected times; where the open row's train is, by its position's own time, late past 10 minutes; alerts (`alertsAsOf`).
- The Provenance line says which numbers are 511's. With no live service: "Live delays and alerts aren't available for these trains right now". Never "none": the schedule alone can't say a train is on time.

## Before hydration

The HTML is the default pair's whatever the address asks, so until hydration nothing outside the station bar names a station or a fare. The placeholders hold the options' height (620px) and the Cadence strip's (28px).
