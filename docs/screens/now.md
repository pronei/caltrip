# Now (`/`)

Shared rules: [`../screens.md`](../screens.md).

Now is Caltrain's page. Over it sits the bar that names the Bay Area and offers the six systems, and `/` can send a rider on to the one they chose last, or to another region once two are listed: [`systems.md`](systems.md).

## The hero

The rider's one saved trip (`caltrip.savedTrip`, no account): the next train with its stops, "Leaves in", fare, **Start this trip** (→ `/ride/<train>`), **Remind me** and "Also leaving". The first visit stores San Francisco → Palo Alto; `/?trip=none` clears it.

- The kit's SavedTrip has no inset: its parts sit straight on the card. Where the card is at least 520px wide inside, the two times share a row, joined by a line, with the stops and "Leaves in" on the row under them; narrower, they stack. The card measures itself, so the HTML is the same everywhere.
- The live label ends the eyebrow's row. Its card's rows: delays and expected times (the origin's station view), alerts (the line-wide topic the strip reads). With `?at` there is no label.
- Start and reverse are links in the HTML, so they work before hydration.
- **Remind me** (RemindButton and RemindNote; `islands/useReminder.ts`, with `lib/remind.ts` loaded on a press or when a reminder is pending) sets a push notification from the live service for the hero's departure, so it rings with the site closed ([`live-service.md`](../live-service.md) › Reminders).
  - It carries its operator, train, origin, scheduled time and lead. The lead is 10 minutes (`DEFAULT_LEAD`, with `LEAD_BY_OPERATOR` for a system that needs another) until the rider picks 5, 15, 20 or 30 under Change; the last pick is kept (`caltrip.remind.lead`).
  - The press asks for permission in the tap itself, then subscribes and posts. Set, the button reads "Reminder · 6:10 PM", the note "Rings 10 min before it leaves" and whether that time is the timetable's or follows 511, and a Toast offers Undo. Pressing again removes it. The button keeps its width; the card grows under it.
  - Pending reminders are in `caltrip.reminders`, posted again if the subscription changed, and gone when the worker says one rang, or 15 minutes after the timetable's departure, when the service drops it. Until then it can be removed: a delay reported later moves the ring but not the button's time. A tap on the notification opens Now with `#rang=<id>`, which the page reads and removes.
  - An ignored prompt gives the button back after 20 s; each later step has 10 s, then "Couldn't set it" with Try again.
  - A train 511 reports cancelled, or skipping the stop, can't be set, and the note says why. Otherwise the button says why not: "Notifications are off", "Can't remind here" (no Web Push, as in an iPhone's browser tab, or no live service), "Offline". Where push can't work the note offers a calendar file with the timetable's time, which says it doesn't follow delays.
  - A replayed recording is named as one ("a replayed 511 recording (illustrative)").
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

One card in two panes, the hero on the left and the next trains on the right, over the line at the full width of the frame. The panes are two islands; the page's grid (`pages/index.astro`) draws the card behind them. Every state of the hero (loading, the empty form, a late-night notice, a cancelled train, the whole day without script) is in the left pane. Planning another trip is the Plan tab's.

The card's row is held at 580px from the first paint, the tallest an ordinary hero gets (540 with the times on one row, 576 when a long pair's title wraps, 579 stacked), so the line under it doesn't move as the page loads. What isn't on every load can still push it: a tip, a late-night notice, a reminder's note, the stops opened.

1. **The next four trains** at the saved trip's origin, in its direction. **Never the hero's train**, so the board follows a trip saved in the empty form and the moment `?at` sets (by the schedule alone, with no live label). Its heading follows them too (`lib/board-heading.ts`):
   - "After the 122", with "San Francisco, southbound" beside it, when every train listed leaves after the hero's, by 511's expected times where it has them;
   - "Next trains · San Francisco southbound" when there is no hero, until the timetable has loaded, and while the board lists a train that leaves before the hero's. One does when it skips the rider's stop (Millbrae to Tamien: the trains that end at San Jose) or when it or the hero runs late. An empty board has this heading too when the hero leaves after its three hours, as at night; when the hero is within them it is "After the 102", and no more trains.

   The live label shares the row of "All departures at …", at the pane's foot; its card has one live row, delays and expected times.
2. **The line at a glance** (`NowDeskIsland.tsx`, kit LineStrip): the line drawn straight with the trains on it now; solid where 511 placed the train, hollow where estimated. "Open the live map" and an InfoTip end its heading's row; the tip and a visible key say what the marks mean. Its words for the source are `lib/positions.ts`, shared with the map; the interval is worded to hold for any number of keys ("every minute or so, and sometimes less often"). Positions move only when 511 reports or the timetable's minute turns. The live label sits over its Provenance line; its card has one live row, where the trains are (the vehicles view). This device's copy isn't drawn: the card says the timetable places the trains. Its box is in the HTML at its final height (214px). Without script it links to the map and the timetable.

A phone has no glance: it would add the strip's code to the phone's page and needs its own layout.
