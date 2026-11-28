# Design handoff: the map pane, second pass

For Claude Design, on the existing canvas **Map pane** (https://claude.ai/artifact/Ahi3UngVgHKz2qP4Yq5krJ), in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). Add to that canvas; keep its components and boards, and change the ones this touches. The system is read-only and code-synced: hand back specs and states, not edits to the published system.

The first brief is `docs/design/map-pane-brief.md`; your answer to it is the canvas as it stands. The map is now built and in use, and the owner has five asks from using it.

## The asks

### 1. The pane can be put away (desktop)

The owner wants to collapse the right-hand pane and have the map take the room. Design:

- **The control.** Where it lives (the pane's edge, its header, the map's control column), what it looks like open and collapsed, 44px, a real button.
- **Collapsed.** Nothing at all, or a narrow rail? Whatever it is, a **picked train must still have a home**: the canvas already has the Glance for the phone's peek; say whether that floats at a corner here.
- **The move.** The pane Departs and Arrives; the map's centre Glides so the same place stays in the middle of the visible map; the compass, locate, zoom and shortcut controls travel with the edge. Show the frames.
- The phone is unchanged: its three sheet heights already do this.

### 2. Each system is a card that opens to its own legend

Today the pane has a list of system switches, and separately a train key and a station key. The owner wants the legend to live with the system:

- **Collapsed card:** swatch, name, count and source ("38 trains · estimated from BART's stop times"), and the on/off switch.
- **Hover** (pointer devices) expands the card to show that system's legend for the map. **Hover-out** collapses it. **A click pins it open** until clicked again. The switch is a separate control inside the card: using it must not expand or pin.
- **Expanded, a system's legend holds:** its lines by name and colour (BART's five, VTA's three, Muni's six; Caltrain's one line with Local, Limited and Express); the train marks that system can show (Caltrain: all four freshness states; BART: estimated only, with a line saying BART publishes stop times, not positions; VTA and Muni: reported and getting old); its stop mark, and for Caltrain the Express stop and places to change.
- **No hover on touch or keyboard:** a tap, Enter or Space toggles the card, which is the same as pinning. Design the phone sheet's version.

The hard parts, which are yours to solve:
- **Nothing should lurch under the pointer.** If an expanding card pushes the cards below it down, the pointer is suddenly over a different card and that one opens. Decide between pushing, overlaying, a fixed slot the legend opens into, or expanding only after a pause; show it working as the pointer sweeps down all six.
- **Pinned and hovered at once:** one pinned card open, the pointer on another. Do both stay open?
- **What happens to the two general keys.** The working answer: **one general key stays, for freshness**, because a halo means "this report is this many seconds old" for every system, and that must read the same everywhere. What differs by system lives in its card: how often it is asked ("Positions from 511, about every minute"; "Estimated from BART's stop times, every 30 seconds") and which marks it can ever show. The station key folds into Caltrain's card. Design to that, and say if it doesn't hold up. Inside a card, train marks and stop marks are still two groups, never one mixed list.
- **A system that is off, has no live data, or isn't in this week's data:** what its card shows expanded.

### 3. A card for a train under the pointer

Hovering any train on the map (a Caltrain chip, or a BART, VTA or Muni dot) shows a small card beside it. It doesn't pick the train; a click still does.

- **What it holds:** which train (Caltrain: service and number; others: system, line by name and colour, destination where known); where it is in words; next stop and time; how late it is now; how its place is known ("reported 40 seconds ago", "estimated from BART's stop times"); and, for Caltrain trains, **how it has run lately**.
- **How it has run lately:** a switch between the last **7 days** and **30 days**, and for the chosen span a short statement with a figure ("On time 26 of 30 days · usually 2 min late"). Decide whether it earns a small drawing (a row of day marks, a bar) or is better as words and figures alone. It must read without colour, and must say where it comes from ("From 511's predictions as Caltrip recorded them").
- **States:** a train on time for all 30 days; a train usually late; fewer than 3 days recorded ("Not enough history yet"); history only since a date; a BART train (live details, no history); a train placed from the timetable alone (no live details).
- **Behaviour to specify:** where the card sits relative to the train and how it avoids the pane, the controls and the map's edge; that it follows the train as the train moves; how long the pointer rests before it shows and how it leaves; what keyboard focus on a train's button shows; that there is only ever one.
- On a phone there is no hover. The same timeliness block goes into the picked train's card in the sheet: design that too.

### 4. Three shortcuts, not four

The Line shortcut is going. The control at the foot of the map becomes **Bay · Area · Station**. Redraw it at both sizes, with none selected (the rider has moved the map), and with Area and Station disabled when no station is near. Bay now frames the ring of the Bay (San Francisco, the Peninsula, San Jose, and the East Bay up to Oakland), so redo the desktop and phone backdrops in that framing.

### 5. A picked train becomes its kind

Every train on the map is a dot. The owner wants a picked one to say what it is: **the dot turns into a badge with a glyph for its kind of vehicle.**

- **Four glyphs, original, told apart by shape alone:** a commuter train (Caltrain, regional rail), a metro train (BART), a light-rail car (VTA, Muni Metro), a boat (ferries). They are drawings of vehicles. They are not, and must not resemble, any agency's logo or roundel.
- **The badge:** about 28px, in the system's colour (Caltrain's in ink), the glyph legible at that size in both themes, with the picked train's pulse round it. Show it on the map beside Caltrain's numbered chip, and alone for a BART train.
- **The transition, frame by frame:** dot to badge on pick (the dot grows and brakes to size; say when the glyph appears and how), badge to dot on close, and what a train does if it is picked while moving. System verbs only; nothing bounces; a reduced-motion twin.
- **The same glyphs elsewhere:** at the head of each system's card (ask 2) and in the hover card (ask 3), so a kind of vehicle is drawn one way everywhere. Show them at each size they are used.

## Rules from the system (unchanged, non-negotiable)

- Tokens only; both themes (Daylight, Railroad Earth). System colours and the traffic ramp exist as tokens now.
- `signal` has three jobs only: Express, the primary action, the now line. It isn't "late", "pinned" or "hovered".
- Colour never carries meaning alone: late and on time, pinned and unpinned, each line of a system, each have a word or a shape.
- Archivo for what is read; Overpass Mono, tabular, for what is scanned (times, numbers, counts, "26 of 30").
- 44px targets; 4.5:1 text; real elements (the card's header is a button with `aria-expanded`; the switch is a switch; the 7/30 choice is a pair of radio buttons or a segmented control).
- Motion uses the system's verbs: cards and the pane Arrive and Depart, the map Glides, small changes Roll; figures never fade; nothing loops; every animation has a reduced-motion twin. A hover card that appears for a moving train must not flicker as the train moves.
- No agency logos or wordmarks.
- One fact once. If a system's count is in its card, it isn't also in a heading.
- Data honesty. Every position, time and history figure says where it came from. A system with no live data says so.
- Weight: the map page is over its script budget today. The pane is server-rendered; expanding cards and the hover card should need very little script and no chart library.

## Sizes, themes, states

1440×900 with the pane open and collapsed, and 390×844 at each sheet height, in both themes. Every state named above, as boards and as states of the existing components (`Layers`, `Picked`, `Pane`, `DeskScreen`, `PhoneScreen`), plus new components for the system card and the hover card.

## Hand back

- The changed and new boards on the same canvas, every state named, both themes.
- An addition to the canvas's spec board: measurements in tokens; the hover timings; the keyboard map for a system card and for the pane's control; what a screen reader hears when a card expands, when it is pinned, when the pane collapses, and when a train's card shows; the motion for each.
- Your decision on each hard part and open question above, in a sentence each.

## Facts you can rely on

- Six systems in the data, all with live data by day. Ferries and regional rail are off at first and sail or run mostly at commute hours, so their cards often read "No live data right now".
- Caltrain publishes positions; BART publishes expected stop times only; VTA light rail, Muni Metro and the ferries publish both; regional rail publishes positions for a handful of trains.
- Timeliness history exists for Caltrain trains only, by train number, and only from the day it ships.
- About 20 Caltrain trains at the evening peak; BART, VTA and Muni together add around 90 marks at night and a couple of hundred by day.
- The pane on the canvas is 400px wide. The map's controls today: back and title top left; compass, locate, zoom in, zoom out in a column at the pane's edge; shortcuts bottom centre; scale bottom left; attribution bottom right.
