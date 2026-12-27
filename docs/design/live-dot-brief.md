# Design handoff: Caltrip's own live dot, and a card that says where the data comes from

For Claude Design, working in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back specs and states, not edits to the published system.

## The ask

Two things that ship together:

1. **A live mark that is Caltrip's own.** Today's is an 8px green circle with a ring that breathes: the same status light every dashboard has. Design a mark that could only be this product's, that still reads as "this is live" at 8 to 12px beside 13px text, and whose states differ in **shape**, not only colour.
2. **A sources card** that opens from that mark: on hover and keyboard focus with a mouse, on tap on a phone. It answers two questions a rider or a sceptic has: *where do these numbers come from*, and *when did each of them last arrive*.

## What exists today

`LiveDot` (`packages/ui/src/components/LiveDot/`): an 8px `good` dot with the Signal pulse ring, always followed by its age in words, "Live · 8 s ago". Past 90 seconds (or when the service says so) the dot turns `late`, the ring stops and the words become "Stale · 2 min". The dot is `aria-hidden`, the words carry the meaning, and it is deliberately not a live region. Every live dot on a screen pulses on one beat. It is not interactive.

It is on eight screens: the Now desk (twice: the departures and the line at a glance), the station board, Plan, the ride page, Alerts, the live map's header, and a station's page.

`Provenance` is the line under every table and card that shows times: "From the published timetable, as of Nov 16." or "Live from 511, updated 8 s ago." or "[ILLUSTRATIVE] values for the prototype." on a `sand` highlight.

`InfoTip` is the kit's small panel that opens from a 44px info button: click, tap or Enter pins it; with a fine pointer it also opens after 350ms of hover or keyboard focus; Escape closes it wherever focus is; it never traps focus and stays 8px inside the viewport. The sources card should behave like it and can be specified as "InfoTip's behaviour with a different trigger and body".

What is wrong today:
- One age stands for several feeds. A station board's "Live · 8 s ago" is the trip-updates feed; the alerts on the same board come from a feed polled every five minutes, and the timetable under both was fetched weeks ago. The rider can't see any of that.
- "511" appears with no explanation. A rider doesn't know it is the Bay Area's regional transit data service, or that BART's trains on the map come from BART directly.
- Stale is a colour change and one word. It doesn't say which part is stale or what the page is showing instead.
- The mark has no identity. It is the most repeated living thing in the product and it is a default.

## Who and when

A rider checking whether to trust "4 min late" before they run for a platform: they glance at the mark, and almost never open the card. The card is for the second look: a rider whose train isn't where the page says, someone deciding whether this unofficial site is worth trusting, the owner checking a feed during an incident. On a phone it is opened by a thumb on a small target next to other controls.

## What the mark must do

1. **Read as live at a glance** at 8 to 12px, in both themes, beside 13px/600 text, without the words.
2. **Be Caltrip's.** Draw from the product's own vocabulary: the Signal verb, a rail signal's aspects, the train marks' notch, the line. Not a wifi fan, not a broadcast icon, not a heartbeat, and never an agency's logo or colours.
3. **Carry every state in its shape** (see States). A colour-blind rider and a greyscale screenshot must tell live from stale from timetable-only.
4. **Keep the words.** "Live · 8 s ago" stays beside it wherever there is room; say what the compact form is where there isn't (the map's header at 390px).
5. **Pulse on the page's one beat** using Signal (1.6s, the Arrive curve, no overshoot). It is the only thing in the product allowed to loop besides the Skeleton's shimmer. Design its reduced-motion twin, which must still look alive rather than broken.
6. **Become a control** without moving anything. On the Now desk the dot shares a 44px row with a link so that live values arriving shift nothing (#114): the trigger must fit that row and be 44px to touch.

## What the card must do

1. **One row per source that feeds *this* screen**, not a list of everything the service polls. For each: who publishes it (in words), what it gives this screen, and when it last arrived.
2. **Say "when" twice where it helps:** an age that ticks ("8 s ago") and a clock time ("5:57:12 PM") so a screenshot stays meaningful. Decide whether both earn their place on every row.
3. **Show the timetable as a source too**, with the date it was fetched and the date it runs out. It is the ground under every live number.
4. **Explain a stale or silent source in a sentence** and say what the page is doing instead ("Showing the timetable until 511 answers.").
5. **Open on hover and focus with a mouse, on tap with a finger,** stay open while the pointer is over it, close on Escape and on a press outside (WCAG 1.4.13). Decide whether a phone gets the same popover or the kit's `Sheet` at peek height.
6. **Never be the only place a fact lives.** A rider who never opens it must still know from the page that a time is live or from the timetable.
7. **Stay small.** At most the sources for one screen: usually two to four rows. No charts, no history, no status page.

## Rules from the system (non-negotiable)

- **Tokens only** for colour, type, spacing, radius and shadow. Two themes, Daylight and Railroad Earth; design both. The mark's colours today are `good` and `late`.
- **`signal` (Caltrain red) has three jobs only:** Express service, the primary action, the now line. It does not mean live, and it never means error.
- **Colour never carries meaning alone.** Every state has a shape and a word.
- **Type:** Archivo for everything read; Overpass Mono with tabular figures for everything scanned: ages, clock times, dates, feed versions.
- **Figures never fade.** An age that ticks swaps at once and travels at most 8px. Only the mark moves.
- **Motion** uses the system's verbs: the card Arrives and Departs (or Rolls, as InfoTip's panel does); the mark's pulse is Signal; nothing bounces; every animation has a reduced-motion twin.
- **Real elements.** The trigger is a `<button>` with an accessible name that says what it opens ("Where this data comes from"), `aria-expanded` and `aria-controls`; the card's content is in the page from the first render, hidden while closed. Touch target at least 44px; text 4.5:1 on its ground in both themes.
- **It is not a live region.** The age re-renders every second and must never be announced.
- **No agency logos or wordmarks.** 511, Caltrain, BART, VTA and Muni are named in words. If a row wants a mark, it is the kit's dashed `LogoWell`.
- **Data honesty.** Every time shown says which source it came from. Values from a recording or a fixture are labelled illustrative, in the card as on the page.
- **One fact once.** Settle what happens to the `Provenance` line on a screen that has the card: it stays, it shortens, or it goes.
- **Weight.** Every page ships under 70 KB of script and several are close. The card should be buildable in about 1 KB on top of what `InfoTip` already costs, with no positioning library.
- **It works before script runs.** Pages are HTML first. Say what the mark is before hydration and with script off (today: no dot at all until live data arrives; the `Provenance` line says "From the published timetable").

## States to design

The mark:
- **Live:** fresh, pulsing.
- **Stale:** the feed is more than 90 seconds overdue. No pulse.
- **Partly stale:** the times are fresh but one source on this screen is not (the usual case: alerts).
- **Timetable only:** the live service hasn't answered or has nothing for this train. Today there is no dot at all; decide whether a quiet mark belongs here.
- **Offline:** the page is showing the last live copy it kept, with its age.
- **Illustrative:** a recording or a fixture, not about now.
- **Reduced motion**, for each of the above that moves.

The trigger: resting, hovered, focused (visible ring), pressed, open.

The card:
- All sources fresh.
- One stale, with its sentence.
- One silent ("No live data right now", the copy the map already uses for a system whose feed is switched off).
- Timetable only.
- Offline.
- Illustrative.
- The longest case: the live map, where each system has its own row.
- Each at its narrowest (inside 390px, 8px from the edges) and at its natural width.

## Sizes and themes

390×844 and 1440×900, both themes. Show the mark and the open card in the places it lives: the Now desk's departures header, the station board header, Plan, the ride page, Alerts, and the live map's header at both sizes (the map's card is the longest, and at 390px it opens over a map with a bottom sheet below it).

## Hand back

- The component as a Design System card: every state of the mark, the trigger and the card, named, in both themes.
- The mark drawn at 8, 10, 12 and 16px on a pixel grid, with the pulse's keyframes described in the system's terms (what scales, what fades, over which part of the 1.6s) and its reduced-motion twin.
- One screen of each place listed above with the card open, at each size.
- A short spec: measurements in tokens; the exact copy of every row and sentence; the keyboard map; what a screen reader hears when the trigger is focused, opened and closed; the motion for open and close; where the card anchors and how it stays in the viewport.
- The decisions you made on the open questions below, each in a sentence.

## Open questions for you to settle

1. Is the trigger the mark alone, or the whole "Live · 8 s ago" label? The label is a bigger target and already 18px tall; the mark alone needs an invisible 44px area that may overlap its neighbours.
2. Ages, clock times, or both, on each row?
3. Does the card show how often a source is asked ("every 45 s")? It explains why 40 seconds old is normal and 3 minutes is not, at the cost of a figure per row.
4. On a phone: a popover like InfoTip's, or a `Sheet`?
5. Does `Provenance` stay on a screen that has the card?
6. Does timetable-only get a mark, or does the absence of one stay the signal?
7. Does the component keep the name `LiveDot` if the mark is no longer a dot?

## Facts you can rely on

Sources, as the product names them today:

| Source | Published by | What it gives | Asked for every |
| --- | --- | --- | --- |
| The timetable | 511 SF Bay (Caltrain's GTFS) | Every scheduled time, stop and service | Once a week, Monday mornings |
| Caltrain trip updates | 511 SF Bay | Delays and expected times on station boards, Plan and ride pages | 45 s |
| Caltrain vehicle positions | 511 SF Bay | Where each train is, on the map and the line at a glance | 60 s |
| Caltrain service alerts | 511 SF Bay | Alerts | 5 min |
| Regional positions | 511 SF Bay | VTA's and Muni's vehicles on the map | 60 s |
| Regional trip updates | 511 SF Bay | Other systems' predictions | 150 s |
| BART's own feed | BART | BART's trains, placed from their expected times | 30 s |

- The timetable in the build today is feed version `20261113`, fetched Nov 16, 2026, valid through Jan 31, 2027. Version, fetch date and end date are known at build time and can be given to the card.
- A feed is stale when its next poll is 90 seconds overdue, its last poll was rejected, or it has not arrived. So trip updates are never stale between polls, and alerts are current until 6.5 minutes after their last poll.
- Every live payload says when it was current (`asOf`), whether it is stale, and where it came from: `511`, `replay` (a recording) or `fixture`. A station board or ride page also knows its alerts' own age separately from its times'. The map knows each system's feed, age and staleness on its own row, and whether its positions are reported or estimated.
- When 511's request budget is short, the regional feeds slow down first and are switched off past 10 minutes; their systems say "No live data right now".
- A train's position can be one of three things: reported by 511, estimated from 511's stop times, or estimated from the timetable. The pages already say which.
- Offline, a page keeps its last live copy and shows it stale, with its age.

What has no data behind it today, so don't design for it: uptime or history of a feed, a count of requests, the name or number of the vehicle that reported a position, who operates the live service, and any per-train "last heard from" time on screens other than the map.
