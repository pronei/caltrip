# Alerts

Shared rules: [`../screens.md`](../screens.md). Matching, ranking and words are `apps/web/src/lib/alerts.ts`, shared by every screen below. Next here: a filter by subject when there are more than five (#235).

## The page (`/alerts`)

Every alert on the line from the alerts topic, in three groups, most severe first: **On your trips** (naming either station of the saved pair, a train serving it in the next three hours, or the whole line), **Across the line**, **Planned**.

- An alert that isn't about lateness says what it is about instead of its severity's word (`alertTopic`): "Elevator", never "Minor delay".
- The live label is at the foot, with one row in its card, alerts, and no timetable row.
- The `when` line says where, then when (`whereLabel`): "Elevator at San Mateo, northbound · Through Oct 31, 2026".

| state | the page |
| --- | --- |
| no alerts | "No alerts from 511 right now", with when it last checked. 511 often has none |
| stale | the same alerts, never more or fewer, with the label "Stale · 3 min" and that there may be newer ones |
| service unreachable | this device's last copy (up to 6 hours), labelled; with none, says so and points to caltrain.com |
| no script | says it can't show live alerts and points to caltrain.com; no old ones |
| no live service in the build | says the site runs on the timetable alone |

## Elsewhere

**How old they are** (`alertsFrom`): alerts carry their own age (`alertsAsOf`, `alertsStale`), since they can be hours older than the board's times. "From 511" becomes "From 511 · Stale · 12 min" or "This device's last copy from 511 · Stale · 125 min". An older service that sends neither gets no claim about age.

| where | what |
| --- | --- |
| Tab badge | the count on the saved trip, from an inline script that fetches `/now/alerts` once after load. No polling. None when offline or nothing on the trip |
| Now | the status strip ([`now.md`](now.md)). An elevator alert doesn't colour it; alone, it reads "1 elevator alert from 511" |
| Station | the station's own current alerts between the direction tabs and the board, landing with the rows. The board waits for them at most 1.5 s |
| Map, Station view | the same, under the departures |
| Ride | the train's, as compact cards after the stops |
| Plan | in the open row they touch |
