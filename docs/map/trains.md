# Map: trains

Part of [`../map.md`](../map.md).

## Where the trains come from

The page reads the live service's `network` view (`services/live/README.md` › Payloads): every train's line, metres along it at `asOf`, whether its place is `reported`, `estimated` or `timetable`, and its previous and next stops.

- While that view is live or reconnecting the page doesn't open `vehicles`. An older service answers `not-found`; the page then follows `vehicles` and draws Caltrain only.
- **Set aside:** a device's own cached copy, and a `network` or `vehicles` view more than 10 minutes behind the page's clock (`lib/heard.ts` › `SET_ASIDE_MINUTES`), judged at each render. The map then draws the timetable's Caltrain trains and no other system's, and the words say the last report isn't used. A newer view brings it back.
- Caltrain trains 511 doesn't place stay, from the timetable, as hollow marks. No other system has timetable trains.
- **The clock** for every mark is the device's plus the service's heartbeat offset (`network.ts` › `pageOffsetMs`).

## Moving between reports (`moving.ts`, `along.ts`)

A train runs from its reported place toward its next stop so as to arrive at the expected time. It never passes that stop on its own; it waits there. A next stop due before the report, a standing train, or no next stop: it stays put. Every line's measured length is within 0.5% of the file's `lengthM` (tested).

## Marks (`trainLayers.ts`, `style.ts` › `MARK`)

| place is | mark |
| --- | --- |
| reported | 6px dot in the system's colour on a `surface` edge, with a still halo that widens with age, widest at 3 minutes |
| estimated | 4px blurred dot, halo always widest |
| the timetable's | hollow |

- One ring on a new report under 20 s old; never on opening the page or for 5 s after coming back to it.
- A tail for the last 30 s of travel, never further back than the reported place; none when standing or under 0.5 m/s.
- Marks are map layers, not DOM. They redraw only as often as the fastest mark moves a pixel (two in the far band), every 100 ms to 10 s, because each redraw repaints the whole map. The loop stops while the tab is hidden. Nothing on the canvas loops.
- With one system on, marks ride their own lines at the same offset as the line and in its colour; one parting factor moves both (`partedAt`).
- Reduced motion: marks hold until the next report, the halo steps every 30 s, nothing rings.

## Caltrain's trains

Each is a button (dot and TrainChip) the controller places every frame; the layers draw only its tail and ring. Colour is the service, which the chip names. A report over 90 s old shows as "getting old" (`AGEING_SECONDS`).

**Where the chip sits** (`chips.ts` › `chooseSides`, `controller.ts` › `placeChips`): left of the dot northbound, right southbound. Where that covers a station's name it takes whichever of the other spots covers least; covering another chip costs more than covering a name. It returns to its own side once free and doesn't flit. Chips look a quarter second after the map goes idle, then at most once a second, never while it moves. A changed spot is there at once. A chip may touch a station mark.

## Picking a train

- Nothing is picked at first. Pick by tapping a train (a 44px target round its dot, and round Caltrain's chip), by its row in "Caltrain trains now", on Lines from the drawing or strip, or by arriving at `/map/?train=522`.
- **Where targets overlap** (`pickAt.ts`): what is painted under the press (another system's dot, or a Caltrain station's mark or name), then the Caltrain train in reach, then the nearest other train. A train standing at a station keeps the tap.
- **The camera never follows a picked train**, though the words say "Following" (the owner's ruling).
- The pick lives in the address, never stored: 1 to 4 digits for Caltrain, `<system>:<id>` for others; anything else is ignored (`selection.ts`).
- **The badge** (`Badge.tsx`): the dot grows (Arrive, 12 to 28px) into a disc in the system's colour with its kind's glyph (`KIND_ICON`), which appears whole once the disc reaches 22px and never scales or fades, with a 2px ring on the Signal pulse. It Departs where the train was. One `aria-hidden` element. Caltrain keeps its numbered chip, 7px off.
- **The card heads the sheet.** Caltrain: service and number, where it is, how that is known, next stop with time and delay, how it has run, "Ride the 522". Others (`words.ts` › `otherTrainParts`): "BART · Green line to Daly City", where, how known with its age, next stop with "about" before an estimated time. A part the view doesn't give is left out. No ride link and no history for them.
- **One close mark** in the card's top corner, 44px, named "Stop following train 522" / "this train" / "this boat". Focus then goes to the train's row, else the section heading (`data-after-pick`), else the pane's button; never to the body.
- **Said once** in one polite region outside the pane (`pickSaid`): following, stopped, or let go because its system or line went off. Never on a position update, nor for the pick a page opens with.
- A pick that isn't running says "Train 9999 isn’t on the line right now."; another system's, "That train isn’t on the map right now."

## A train's card

Resting a pointer on a train for 150 ms shows one card beside it (`TrainCard.tsx`). It doesn't pick. Same words as the picked card. For other systems it says history is kept for Caltrain only.

**How it has run** (`Timeliness`, `history.ts`): a 7 / 30 days choice (not stored) and one sentence, "On time 4 of 5 days · typically 2 min late".

- Cancelled days are left out of the count and said on their own line. Under 3 days observed: "Not enough history yet". Until 30 days are recorded, the 30 start "Since Nov 19:".
- Always closes with "From 511’s predictions as Caltrip recorded them". `signal` is not "late".
- The file is `/history/trains`, fetched once, the first time a card shows. A built site takes only `source: "511"`. Without it: "How it has run isn’t available right now."

**Placement** (`TrainCard.place.ts`): right of the train, 16px off; flipped left where it would come within 12px of a control, the pane or the map's edge; slid vertically to stay clear; ties go right. It never covers its own train, keeps its side while that side works, and hides while the train is off the map. It lingers 300 ms so the pointer can cross to it, and moves at once to another train. Arrive 220 ms, Depart 165 ms, 8px.

**Not a tooltip.** One host, `aria-hidden`; its 7 / 30 stays out of the tab order. Touch shows nothing: a tap picks. Keyboard focus on a train's row shows the card; Escape hides it (below); the row's label carries the history in words. The card loads with the map's lazy chunk (`chrome.ts`).

## Escape

`escape.ts`: closes the topmost thing open, wherever focus is, **one per press**:

1. An open InfoTip or sources card.
2. A train's card beside its mark.
3. On Lines, a pick ([`lines.md`](lines.md) › Picks).
4. Below 900px, a risen sheet, down to peek. Focus that was in it goes to the Systems button if that raised it, else to the sheet's handle.
5. The picked train, with the close mark's focus rule (from the floating glance, to the pane's button).

In the Station view only the sheet.
