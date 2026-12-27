# On board and Timetable

Shared rules: [`../screens.md`](../screens.md).

## On board (`/ride/[train]`)

One page per train running on the service day, both directions.

- A vertical RouteMark from the rider's origin (the saved pair's stations where the train calls there, else its ends); the marker Glides between positions. The next stop is large, with its time and the arrival, delays applied.
- "Remind me two stops out" is a Toggle that shows a `role="status"` notice while the page is open. A tap-off nudge on arrival.
- Works without live data, from schedule positions, labelled.
- The live label and the Provenance line come last. The card's rows: this train's delay; where this train is, by the position's own time, late past 10 minutes (`SET_ASIDE_MINUTES`, since the trip view doesn't judge it); alerts.
- If the calendar code can't load, the published stops and times stay, the label says "Timetable" and the card says part of the page didn't load.
- Only alerts about this ride show: an elevator to the other direction's platform doesn't, and word about the train doesn't when the page shows another service day's run.
- The train's alerts come after the stops, with a link beside the train's line, because under the header they pushed the stops down.
- From 960px the summary card is sticky on the left while the stops scroll.
- "Replay this ride" is for development: the dev server or `?replay`.

## Timetable (`/timetable`)

- The station bar shared with Plan, "Fastest only", and three tabs every day: **Today** (the default, with its day, "Today · Sat"), **Weekdays** and **Weekends**.
- **Today:** the service running today, holidays included, from 40 minutes back to the end of the service day. After-midnight trains are included; just after midnight, last night's still to leave come first. Departed rows greyed, the now line, the next train highlighted.
- **Weekdays:** the whole next ordinary weekday (no holiday or modified day), named in the caption ("Monday, Dec 28"). **Weekends:** the whole coming weekend day. Neither has a now line. No tracks or delays outside the scenario.
- On a list with only Local trains Fastest only is off and a line says why ("Weekend trains are all Local.").
- The HTML has a typical weekday's and weekend's whole timetables, with Weekdays chosen until the island has the clock and today's rows. If the schedule can't load, those stay and Today says so. The Today panel keeps the rest of the first screen.
- An empty panel is one plain line, not an EmptyState, for the script budget.
- "Saved offline" shows once the service worker has kept the page; it is 140px wide in every state, so the header never re-wraps.
- PDF is `window.print()` with a print stylesheet.
