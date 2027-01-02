# Stations

Shared rules: [`../screens.md`](../screens.md).

## A station (`/stations/[id]`)

- Header: name and zone. Construction shows only as per-train changed tracks ("Trk 2 → 4"), never as a station-wide banner.
- **The live label** ends the direction tabs' row, in short words below 600px ("Live · 8 s", "Alerts late"). Its card's rows: delays and expected times, alerts (`alertsAsOf`; no row from a service that sends no age).
- **The board:** direction tabs over DepartureRows, from 10 minutes back to 90 minutes ahead. Every station has both directions; the end of the line says so. An empty window gives the reason and the next train's day, time and page: "No northbound trains on weekends", "Next: Monday 5:52 AM, to San Jose Diridon.", "Train 805 and its stops". The reason is "No more northbound trains today" after the last, or "… in the next 90 minutes" when one leaves later today. Stanford says "No regular service" and its nearest station. Without script both render under headings. On a phone the board fills the rest of the first screen, before and after hydration.
- **At the station:** a card only where the station has data. No section or heading without any, so production shows none. Parking is unsourced ([`../facts.md`](../facts.md)); Clipper is Plan's fact.
- **Connections:** ConnectionCards for the main services, one open at a time, named "weekdays only" (or weekends) where its routes run only then; minor ones on one "Also" line (`Connection.minor`). A link to the map's Station view.

## The index (`/stations`)

Every station of the six systems, by system and then by line, as links in the HTML. `lib/stationsList.ts` makes the list at build time from the network file, and `stations/model.ts` narrows it. Every figure on the page is counted from that list.

- **A system is a section:** its mark (the kit's SystemTile, never a logo), its name, how many lines are listed ("6 lines", or "5 of 6 lines" when a search or a switch leaves some out) and how many stations, each counted once, with the system's noun (`NOUN`: station, Muni's stop, a ferry terminal). Systems go in `SYSTEMS`' order.
- **Under it, each line is one list,** first stop to last without a break: the line's colour as a dot, "Red", its count, its two ends below. The lines stand side by side, as many as fit at 270px each and one on a phone, in the map key's order. A station on three lines is in three lists. A system with one line (Caltrain) has no line head: the ends are beside its name, and the line wraps into the same columns. Caltrain's is in the schedule's order, which has Stanford; the network file doesn't.
- **Stops on no line's list** end their own system's section as "Other stops", with why: "Each line lists its stops one way. These are served only on the way back, or by some trips." A list is one trip's stops ([`../data/network.md`](../data/network.md) › Lines). In the feed of 2027-01-02 they are 12 of Muni's: 11 only the return trip calls at, and Ulloa & Lenox, which only short runs do. The network file doesn't say which line each is on, so neither does the page.
- **A row** hangs on its line: the name without the feed's "BART" or "Station" after it, the marks of the other systems to change to, this system's other lines here as dots (five to a row), and Caltrain's "Zone 2" or "No regular service". Its own system's mark is on the section's head only. What marks and dots say is also said in words for a screen reader, its system first. Caltrain's rows link to their pages, any other to the Lines view at that stop (`/map/lines/?stop=`). The other stops aren't on that view, which says so; they wait for the station pane (#294).
- **Chips:** All and the six systems, one chosen at a time, each with how many of its stations match the search. A system with no lines this week is disabled and says so. On a phone the row scrolls sideways.
- **The card of lines** hangs from the chip of a system with several lines: a switch a line, "All on", "All off". In: a mouse resting 150 ms on the chip, a press, or Down from the chip. Out: the mouse leaving chip and card, a press or focus elsewhere, Escape, a scroll of more than 12px. On a short or zoomed screen a press or Down first brings the chip up, so the card fits above the tab bar; a scroll that only shows a focused switch doesn't close it. By touch a tap elsewhere closes it and does nothing else, and so does a second tap on the chip. It is the one place a card opens under a resting pointer (the owner, 2026-12-30). The switches hold for the visit and aren't stored.
- **The search bar** ("Search stations, stops and places") narrows by name in every system, accents and marks folded, and marks the letters that match by weight and an underline. The count is beside it ("36 of 298"); a phone shows it on the chips instead. The system's name or "station" may be typed beside the name ("millbrae bart"). Enter opens the station when one is left, or several at one place (Millbrae: Caltrain's); places that only share a name (two Civic Centers) open nothing.
- **Shunt** is how all three narrow it: what leaves Departs, the rest Carry, what joins Arrives. Only rows near the screen move. Figures swap at once.
- **Nothing left:** "No station matches “xyz”", or "Every line here is switched off" with a button that switches them back on.
- **Without script** every group and row is there, the form GETs `/stations?q=`, and there are no chips, card or "Near me".

### Places

Data and the rule for which stations a card lists: [`../data/places.md`](../data/places.md).

- Up to five places under the station matches, best first; among equals, one within reach of the line ranks above a far one. Places that would list the same stations share one card, with a range of distances.
- A card lists the three nearest Caltrain stations with straight-line distances, and "Plan from here" / "Plan to here" for the nearest. Past 5 miles: "A long way from the Caltrain line."
- BART and VTA light rail stations are plain text with a distance: no links, times or fares. No travel times anywhere.
- Sources in small print under the cards.
- If the data can't load, station matches still work and one line says "Places need a connection the first time." A failed load is tried again on the next keystroke.

### Near me

A script-only button in the search bar. It asks only on click, and the position stays on the device and is saved nowhere. While asking it is `aria-disabled`, not `disabled`, so focus stays. One `role="status"` line has the result, or words for refused, unavailable, timed out, unsupported and offline: a failed file load is the network's doing, not the device's.
