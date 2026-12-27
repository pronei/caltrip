# Stations

Shared rules: [`../screens.md`](../screens.md).

## A station (`/stations/[id]`)

- Header: name and zone. Construction shows only as per-train changed tracks ("Trk 2 → 4"), never as a station-wide banner.
- **The live label** ends the direction tabs' row, in short words below 600px ("Live · 8 s", "Alerts late"). Its card's rows: delays and expected times, alerts (`alertsAsOf`; no row from a service that sends no age).
- **The board:** direction tabs over DepartureRows, from 10 minutes back to 90 minutes ahead. Every station has both directions; the end of the line says so. An empty window gives the reason and the next train's day, time and page: "No northbound trains on weekends", "Next: Monday 5:52 AM, to San Jose Diridon.", "Train 805 and its stops". The reason is "No more northbound trains today" after the last, or "… in the next 90 minutes" when one leaves later today. Stanford says "No regular service" and its nearest station. Without script both render under headings. On a phone the board fills the rest of the first screen, before and after hydration.
- **At the station:** a card only where the station has data. No section or heading without any, so production shows none. Parking is unsourced ([`../facts.md`](../facts.md)); Clipper is Plan's fact.
- **Connections:** ConnectionCards for the main services, one open at a time, named "weekdays only" (or weekends) where its routes run only then; minor ones on one "Also" line (`Connection.minor`). A link to the map's Station view.

## The index (`/stations`)

The 31 stations by zone, as links; Stanford says "No regular service". Search ("Search stations and places") filters names as you type and GETs `/stations?q=` without script. Enter with exactly one match opens it.

### Places

Data and the rule for which stations a card lists: [`../data/places.md`](../data/places.md).

- Up to five places under the station matches, best first; among equals, one within reach of the line ranks above a far one. Places that would list the same stations share one card, with a range of distances.
- A card lists the three nearest Caltrain stations with straight-line distances, and "Plan from here" / "Plan to here" for the nearest. Past 5 miles: "A long way from the Caltrain line."
- BART and VTA light rail stations are plain text with a distance: no links, times or fares. No travel times anywhere.
- Sources in small print under the cards.
- If the data can't load, station matches still work and one line says "Places need a connection the first time." A failed load is tried again on the next keystroke.

### Use my location

A script-only button. It asks only on click, and the position stays on the device and is saved nowhere. While asking it is `aria-disabled`, not `disabled`, so focus stays. One `role="status"` line has the result, or words for refused, unavailable, timed out, unsupported and offline: a failed file load is the network's doing, not the device's.
