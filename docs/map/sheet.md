# Map: the pane and the sheet

Part of [`../map.md`](../map.md). The kit Sheet, `persistent`: from 900px a 400px pane on the right, below that a bottom sheet. Parts are in `baymap/pane/`; bodies are `bay.tsx`, `area.tsx`, `station.tsx`. Planned changes to the phone's sheet: [`../roadmap/wp27-phone-sheet.md`](../roadmap/wp27-phone-sheet.md).

## Bay

"Trains on the Bay now" over the date and time, then in order:

1. The picked train's card.
2. **On the map:** the six SystemCards, the status line, "Show the usual systems", the Key, then Roads with the traffic switch.
3. **Caltrain trains now**, with a link to Lines ("Every line, stop by stop"): Southbound then Northbound, each in line order, every row a button. Then the Provenance line and the train key, which is about freshness only.
4. With one system on that isn't Caltrain, **its stations by line** (`SystemStations.tsx`): a disclosure per line, each stop a button that brings it to the middle at zoom 14 or closer without snapping to a Caltrain station. Chosen before the map is ready, the last one is where it goes when it is; where the map failed, the stops are words, not buttons.
5. The 30 stations as links: Express in words, the systems each connects to.

**Provenance words** (`lib/positions.ts` › `positionsNote`): the interval is Caltrain's row's own (it depends on how many keys work); "511 has none right now" only once 511 has answered with a current view.

**Timetable words:** until it comes, "Loading the timetable…"; if it can't, "The timetable couldn’t load here. Every train is on the Timetable page."; without script, "Train positions need script. The timetable has every train."

## Area

The station's name over zone, Express stop and "Change for BART"; then:

1. The picked train, then the scenario's notices.
2. **Caltrain from here:** the next four departures.
3. **Change here** (`ChangeHere.tsx`, `useLive("connections:<station>")`): per system one source line and up to four departures, "in 6 min", never negative. Long names wrap, never cut. A silent system says "No live times right now"; once its feed has reported before, also "Its last usable report is 9 minutes old, so no times are shown." Its timetable link is matched by 511's operator id, never by the agency's name.
4. **Caltrain trains near**, each row saying its direction.
5. **Buses and shuttles within 350 m**, saying weekdays or weekends where that is so.
6. Links, then On the map as chips (kit SystemRow `chip`).

## System cards

`useSystemCards`; card spec in the kit's SystemCard README.

- The head is a button only when the system has line chips; Caltrain's is plain words. Its switch sits beside it and never opens it.
- **A card opens only when pressed.** Pointing shows nothing. An opened card holds only its line chips.
- Off: hollow tile, "Off · …". Missing from the week's data: grey, switch disabled.
- Without script the cards are hidden and the Key stands in.

## The phone's sheet

- Peek is 92px, then half, then full (to 72px below the top; not modal). The camera keeps the peek's framing.
- At peek the handle and header are one button of two lines (`Glance.tsx`): the picked train's next stop, else the count and time, else the snapped station's next Caltrain.
- The handle steps peek → half → full → peek and its name says the next step.
- Escape lowers a risen sheet to peek ([`trains.md`](trains.md) › Escape).
- Keyboard focus entering the body at peek opens it to half; Tab below the fold at half opens it fully. A tap on something scrolled into view leaves it at half.

## The pane put away (from 900px)

- A real button on top of the controls, there from hydration ("Hide panel" / "Show panel", `aria-expanded`). Not offered while the map has failed, or in the Station view.
- Away, the pane slides off, the controls ride its edge and the camera Glides so the same place stays in the middle. The pane is `inert`; focus that was in it goes to the button.
- A picked train floats its glance (360 × 76, top right), which opens the pane at its card.
- Kept on the device (`caltrip.mapPane`) and applied before first paint by an inline script in `BayMapPage.astro`, which brings the pane back if the island hasn't reported in after 5 s of being visible.

## Modes

A mode the rider reaches before its code arrives shows the Skeleton; one that can't load says so and links to the page that has it ("The Bay's trains and stations couldn't load here. Open the Bay map").

## Settled questions

Don't reopen these without a note in the PR: the train key and the station key are never one legend; Caltrain is first in the Area, then Change here; the long system name wherever a rider reads or operates, the short one only along the lines; a returning rider's own set is marked only by the count; a switch never moves a map the rider has moved.
