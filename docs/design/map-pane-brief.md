# Design handoff: the map's side pane

For Claude Design, in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back specs and states, not edits to the published system.

This is the one brief for the pane. It replaces the first version of this file and a second brief that briefly sat beside it; nothing else needs to be read first.

## Where things stand

- **The map is built and in use**: a free map of the Bay (drag, pinch, turn) with Caltrain as the thick ink line and BART, VTA light rail, Muni Metro, ferries and regional rail as coloured lines; every system's trains as marks that say how fresh their place is; a snap to a station when a rider zooms in on one; a traffic layer for slow roads.
- **The pane in the app is still a placeholder**, built to a prototype's layout.
- **A canvas already exists: "Map pane"** (https://claude.ai/artifact/Ahi3UngVgHKz2qP4Yq5krJ), exported to `docs/design/map-pane/` on 2026-11-26 (46 boards and a spec). It answers the first version of this brief. **Work on that canvas**: keep its components and boards, keep what still stands, and change what the asks below change. Its decisions are listed under "Already settled" so they aren't reopened by accident.

## The ask

Design the pane that sits beside the live map on desktop and is the bottom sheet on a phone, and the few things on the map that belong with it. The owner's asks, in their words where they gave them:

1. **Express stops must be easier to tell from other stops** in the pane's station list.
2. **The key to the trains and the key to the stations are never one mixed legend.**
3. **The pane can be put away**: "an option to expand/collapse it and let the map readjust accordingly."
4. **Legends live with their system**: "when I hover over a System, it expands to show its legend for the map; clicking it keeps it persisted, otherwise hover-out collapses it again."
5. **A card for a train under the pointer**, "a card-like tooltip on hovering upon a live train dot", with how the train has run over the last 7 and 30 days.
6. **A picked train becomes its kind**: "a custom transition from dot to icon (Caltrain, BART, VTA, Muni Metro and ferry, etc) for the click on the dot."
7. **Three shortcuts, not four**: the Line view is retired.

Asks 1 and 2 are answered on the canvas. Asks 3 to 7 are new.

## Already settled on the canvas (keep unless an ask below changes it)

1. **Express stops** read by three things at once: the word EXPRESS in its badge, the name in bold, and a larger, heavier mark on a line drawn down the list.
2. **The two keys** sit beside what they explain and stay open: the train key closes the trains list, the station key opens the stations list. *Ask 4 changes part of this; see below.*
3. **At peek** the phone sheet shows two lines and the whole strip is one button: the picked train's next stop, time and delay; else the count and the time; snapped to a station, its name and next Caltrain.
4. **Trains now** is grouped by direction, Southbound then Northbound, each in line order.
5. **No chip row over the map** on a phone: one Systems button in the header opens the sheet to "On the map".
6. **Traffic** goes with the systems under its own heading: one "On the map" section, Rail and ferries, then Roads.
7. **On the Area view** Caltrain comes first, then Change here.

The pane is 400px wide from 900px up; the sheet has peek (92px), half and full. Order on the Bay view: the picked train, Caltrain trains now with the train key, On the map (systems, then roads), Stations with the station key, sources.

## Who and when

A rider on a phone on a platform or a train, one-handed, glancing: where is my train, what can I change to here. On desktop, someone planning: a wide window, the pane open beside the map, a pointer that can hover. Most visits are a few seconds.

## The new asks

### 3. The pane can be put away (desktop)

- **The control.** Where it lives (the pane's edge, its header, the map's control column), what it looks like open and collapsed, 44px, a real button.
- **Collapsed.** Nothing at all, or a narrow rail? Whatever it is, **a picked train must still have a home**: the canvas has the Glance for the phone's peek; say whether that floats at a corner here.
- **The move.** The pane Departs and Arrives; the map's centre Glides so the same place stays in the middle of the visible map; the compass, locate, zoom and shortcut controls travel with the edge. Show the frames.
- The phone is unchanged: its three sheet heights already do this.

### 4. Each system is a card that opens to its own legend

Today "On the map" is a list of switches, and the keys sit elsewhere.

- **Collapsed card:** the system's glyph (ask 6), name, count and source ("38 trains · estimated from BART's stop times"), and the on/off switch.
- **Hover** (pointer devices) expands the card to that system's legend. **Hover-out** collapses it. **A click pins it open** until clicked again. The switch is a separate control inside the card: using it must not expand or pin.
- **Expanded, a system's legend holds:** its lines by name and colour (BART's five, VTA's three, Muni's six; Caltrain's one line with Local, Limited and Express); the train marks that system can ever show (Caltrain: all four freshness states; BART: estimated only, with a line saying BART publishes stop times, not positions; VTA, Muni and ferries: reported and getting old); its stop mark; and how often it is asked ("Positions from 511, about every minute"; "Estimated from BART's stop times, every 30 seconds").
- **No hover on touch or keyboard:** a tap, Enter or Space toggles the card, which is the same as pinning. Design the phone sheet's version.

What this does to the keys (the working answer; say if it doesn't hold up):
- **One general train key stays, for freshness**, where the canvas has it, by the trains list. A halo means "this report is this many seconds old" for every system, and that must read the same everywhere, even though systems are asked at different rates.
- What differs by system (its lines, which marks it can show, how often it is asked) moves into its card.
- The station key stays with the Stations list as the canvas has it, or moves into Caltrain's card: your call, in a sentence.
- Inside a card, train marks and stop marks are two groups, never one mixed list.

The hard parts, which are yours to solve:
- **Nothing should lurch under the pointer.** If an expanding card pushes the cards below it down, the pointer is suddenly over a different card and that one opens. Decide between pushing, overlaying, a fixed slot the legend opens into, or opening only after a rest; show it working as the pointer sweeps down all six.
- **Pinned and hovered at once:** one pinned card open, the pointer on another. Do both stay open?
- **A system that is off, has no live data right now, or isn't in this week's data:** what its card shows expanded.

### 5. A card for a train under the pointer

Hovering any train on the map (a Caltrain chip, or a BART, VTA, Muni or ferry dot) shows a small card beside it. It doesn't pick the train; a click still does.

- **What it holds:** which train (Caltrain: service and number; others: system glyph, line by name and colour, destination where known); where it is in words; next stop and time; how late it is now; how its place is known ("reported 40 seconds ago", "estimated from BART's stop times"); and, for Caltrain trains, **how it has run lately**.
- **How it has run lately:** a choice between the last **7 days** and **30 days**, and for the chosen span a short statement with figures ("On time 18 of 21 days · usually 1 min late", "Cancelled once"). Decide whether it earns a small drawing (a row of day marks, a bar) or reads better as words and figures alone. It must read without colour, `signal` is not "late", and it always says where it comes from ("From 511's predictions as Caltrip recorded them").
- **States:** on time nearly every day; usually late; a cancellation in the span; fewer than 3 days recorded ("Not enough history yet"); history only since a date ("Since Dec 3"); a BART train (live details, no history); a train placed from the timetable alone (no live details).
- **Behaviour to specify:** where the card sits relative to the train and how it keeps clear of the pane, the controls and the map's edge; that it follows the train as the train moves without flickering; how long the pointer rests before it shows and how it leaves; what keyboard focus on a train's button shows; that there is only ever one.
- **On a phone there is no hover.** The same block goes into the picked train's card in the sheet: design that too.

### 6. A picked train becomes its kind

Every train on the map is a dot (Caltrain's with a numbered chip). A picked one should say what it is: **the dot turns into a badge with a glyph for its kind of vehicle.**

- **Four glyphs, original, told apart by shape alone:** a commuter train (Caltrain, regional rail), a metro train (BART), a light-rail car (VTA, Muni Metro), a boat (ferries). They are drawings of vehicles. They are not, and must not resemble, any agency's logo or roundel.
- **The badge:** about 28px, in the system's colour (Caltrain's in ink), the glyph legible at that size in both themes, with the picked train's pulse round it. Show it on the map beside Caltrain's numbered chip, and alone for a BART train and a ferry.
- **The transition, frame by frame:** dot to badge on pick (the dot grows and brakes to size; say when the glyph appears and how), badge to dot on close, and what happens when a moving train is picked. System verbs only; nothing bounces; a reduced-motion twin.
- **The same glyphs elsewhere:** at the head of each system's card (ask 4) and in the hover card (ask 5), so a kind of vehicle is drawn one way everywhere. Show them at each size they are used.

### 7. Three shortcuts, not four

The Line shortcut is gone. The control at the foot of the map is **Bay · Area · Station**. Redraw it at both sizes, with none selected (the rider has moved the map), and with Area and Station disabled when no station is near. Bay now frames the ring of the Bay (San Francisco, the Peninsula, San Jose, and the East Bay up to Oakland; never Gilroy or Antioch), widening or narrowing to the systems switched on. Redo the desktop and phone backdrops in that framing.

## Rules from the system (non-negotiable)

- **Tokens only** for colour, type, spacing, radius and shadow. Two themes, Daylight and Railroad Earth; design both. System colours (one per system; Caltrain is ink) and a four-step traffic ramp exist as tokens.
- **`signal` (Caltrain red) has three jobs only:** Express service, the primary action, the now line. It isn't "late", "selected", "pinned", "hovered" or "congested".
- **Colour never carries meaning alone.** Express, a system, each line of a system, late and on time, pinned and unpinned, a traffic step, a stale feed: each has a word or a shape as well.
- **Type:** Archivo for everything read; Overpass Mono with tabular figures for anything scanned (times, train numbers, counts, "18 of 21").
- **Touch targets at least 44px;** text 4.5:1 on its ground in both themes.
- **Real elements:** switches are switches, the trains list is buttons, stations are links, a card's header is a button with `aria-expanded`, the 7/30 choice is radio buttons or the segmented control. Full keyboard use and a visible focus ring.
- **Motion** uses the system's verbs: cards and the pane Arrive and Depart, the map Glides, small changes Roll; figures never fade; nothing loops in the pane; every animation has a reduced-motion twin.
- **No agency logos or wordmarks.** Systems are named in type and drawn as swatches and vehicle glyphs.
- **One fact once.** A count in a system's card is not repeated in a heading. Don't add content to fill the pane.
- **Data honesty:** every position, time and history figure says where it came from. A system with no live data says so; it is never dressed up.
- **Weight:** the map page is over its script budget today. The pane is server-rendered; expanding cards and the hover card should need very little script, no virtualised lists and no chart library.

## States to design

Everything already on the canvas stays (the Bay and Area panes, the picked train, the trains list, the stations list, Change here, the sheet at each height). Added by this brief:

- **The pane:** open, collapsed, and collapsed with a train picked.
- **A system card:** collapsed, hovered open, pinned open, pinned with another hovered; for a system that is on, off, without live data right now, and missing from this week's data; with one system on (its lines in their own colours). On the phone sheet.
- **The hover card:** every state listed under ask 5, near the pane, near the map's edge, and over a busy stretch of line.
- **The picked badge:** each of the four kinds, at rest and through its transition.
- **The shortcut control:** Bay selected, Area selected, Station selected, none selected, Area and Station disabled.

## Sizes and themes

1440×900 with the pane open and collapsed, and 390×844 at each sheet height, each in both themes.

## Hand back

- The changed and new boards on the same canvas, every state named, both themes; new components for the system card, the hover card and the badge beside the existing ones.
- Additions to the canvas's spec board: measurements in tokens; the hover timings; the keyboard map for a system card and for the pane's control; what a screen reader hears when a card expands, when it is pinned, when the pane collapses, when a train's card shows and when a train is picked; the motion for each.
- Your decision on each hard part and open question, in a sentence each.

## Open questions for you to settle

1. Collapsed, is the pane nothing or a rail, and where does a picked train live?
2. How does a system card open without moving the cards below it out from under the pointer?
3. Does the station key stay with the Stations list or move into Caltrain's card?
4. Does timeliness earn a drawing, or is it words and figures?
5. Where does the hover card sit, and what does it do when the train is at the map's edge?
6. When does the glyph appear in the dot-to-badge transition?

## Facts you can rely on

- 30 stations with regular service on the line (Stanford is event-only), in six fare zones. Express stops are flagged in the data.
- Places to change, from the data: San Francisco (Muni Metro), Millbrae (BART), Mountain View (VTA light rail), San Jose Diridon (VTA light rail, ACE, Capitol Corridor), and others the weekly data build finds within 450 m.
- Six systems, all with live data by day. Ferries and regional rail are off at first and run mostly at commute hours, so their cards often read "No live data right now".
- Caltrain publishes positions; BART publishes expected stop times only, so its trains are always estimated; VTA light rail, Muni Metro and the ferries publish both; regional rail publishes positions for a handful of trains.
- Systems are asked at different rates: Caltrain's and the regional positions about every minute, BART's stop times every 30 seconds; all slow down when request keys are short.
- Timeliness history exists for Caltrain trains only, by train number, and only from the day it ships.
- About 20 Caltrain trains at the evening peak. By day BART, VTA, Muni and the ferries add around 180 marks; only Caltrain's trains are listed in the pane.
- Bus connections have no live times. Nothing else about a station (parking, elevators, bikes) has data behind it: don't design for it.
- The map's controls today: back and title top left; compass, locate, zoom in, zoom out in a column at the pane's edge; shortcuts bottom centre; scale bottom left; attribution bottom right.
