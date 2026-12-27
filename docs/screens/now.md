# Now (`/`)

Shared rules: [`../screens.md`](../screens.md).

## The hero

The rider's one saved trip (`caltrip.savedTrip`, no account): the next train with its stops, "Leaves in", fare, **Start this trip** (→ `/ride/<train>`), **Remind me** and "Also leaving". The first visit stores San Francisco → Palo Alto; `/?trip=none` clears it.

- The live label ends the eyebrow's row. Its card's rows: delays and expected times (the origin's station view), alerts (the line-wide topic the strip reads). With `?at` there is no label.
- Start and reverse are links in the HTML, so they work before hydration.
- Remind me is only a pressed toggle kept on the device (`caltrip.remind.<train>`): nothing is sent.
- "Also leaving" is hidden from 960px, where the board beside the hero lists those trains.
- With no saved trip: an EmptyState and a form that saves a pair with two StationPickers. It exists only after hydration, in its own chunk.

Under it, in the order they can arrive, so nothing already placed is pushed: the StatusStrip, the tip, then, for a replay or a device copy only, where the delays came from.

**The status strip** ([`alerts.md`](alerts.md)) follows the line-wide alerts topic, so its count is the Alerts page's "On your trips". Its box is held at two lines from first paint ("Checking 511 for alerts…"). An old copy says how old and never shows the OK mark (`status="unknown"`).

**The tip** (`lib/hero.ts` › `tipFor`) shows only when it tells the rider something the list doesn't: a later train that arrives first, or the hero's train late or cancelled. Arrivals count 511's delays; a cancelled train is never suggested. No tip, no space kept.

## Late night (`heroAt`)

- **Last train close** (within the hour): it takes over the hero with a `sand` notice naming when trains run again, and nothing under "Also leaving". If an earlier train leaves first, the notice says when the last one leaves.
- **Gone:** the hero shows the first train back, "Service resumes at 4:55 AM".
- **First train soon** (within 90 minutes): "First train this morning".
- Weekends and holidays follow their calendars.

## Desktop, from 960px

Hero on the left; on the right:

1. **Plan a trip:** a GET form to `/plan` with two StationPickers. The page draws the closed fields; a lazy chunk makes them live. It submits without script.
2. **The next four trains** at the saved trip's origin. **Never the hero's train.** The live label shares the row of "All departures at …"; its card has one live row, delays and expected times.
3. **The line at a glance** (`NowDeskIsland.tsx`, kit LineStrip): the line drawn straight with the trains on it now; solid where 511 placed the train, hollow where estimated. An InfoTip and a visible key say what the marks mean. Its words for the source are `lib/positions.ts`, shared with the map; the interval is worded to hold for any number of keys ("every minute or so, and sometimes less often"). Positions move only when 511 reports or the timetable's minute turns. The live label sits over its Provenance line; its card has one live row, where the trains are (the vehicles view). This device's copy isn't drawn: the card says the timetable places the trains. Its box is in the HTML at its final height (214px). Without script it links to the map and the timetable.

A phone has no glance: it would add the strip's code to the phone's page and needs its own layout.
