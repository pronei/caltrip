# Stations

Shared rules: [`../screens.md`](../screens.md).

## A station (`/stations/[id]`, and `/sac/stations/[id]` for Sacramento)

One page for every region (`components/StationPage.astro`). The way back and the name are every station's; the rest is there because the station has the data for it. A station of the Bay's main railway, Caltrain, has the parts below. One of a system with a published timetable alone has [the parts after them](#a-station-with-a-published-timetable-alone). BART's, Muni's and VTA's have no page: their stop times aren't in the repo.

- Header: name and zone. Construction shows only as per-train changed tracks ("Trk 2 → 4"), never as a station-wide banner.
- **The live label** ends the direction tabs' row, in short words below 600px ("Live · 8 s", "Alerts late"). Its card's rows: delays and expected times, alerts (`alertsAsOf`; no row from a service that sends no age).
- **The board:** direction tabs over DepartureRows, from 10 minutes back to 90 minutes ahead. Every station has both directions; the end of the line says so. An empty window gives the reason and the next train's day, time and page: "No northbound trains on weekends", "Next: Monday 5:52 AM, to San Jose Diridon.", "Train 805 and its stops". The reason is "No more northbound trains today" after the last, or "… in the next 90 minutes" when one leaves later today. Stanford says "No regular service" and its nearest station. Without script both render under headings. On a phone the board fills the rest of the first screen, before and after hydration.
- **At the station:** a card only where the station has data. No section or heading without any, so production shows none. Parking is unsourced ([`../facts.md`](../facts.md)); Clipper is Plan's fact.
- **Connections:** ConnectionCards for the main services, one open at a time, named "weekdays only" (or weekends) where its routes run only then; minor ones on one "Also" line (`Connection.minor`). A link to the map's Station view.

### A station with a published timetable alone

Sacramento's 55, at `/sac/stations/<station>/` (`components/ScheduledStation.astro`).

- **Its lines** under the name, each with its colour, its name and its two ends.
- **A photo,** when `stations/photos.json` has one; none has yet.
- **Departures:** the pane's own part, each line each way, "Blue to CRC" ([In a region under its own address](#in-a-region-under-its-own-address)). They come after hydration, in a place kept for them.
- **The whole day,** for weekdays, Saturdays and Sundays: every departure each way, and where it ends when that is short of the line's end. It is in the HTML, open for a reader without script and closed with it. Each kind of day is taken from an ordinary one in the feed; the days that run another's are named under them ("Monday, January 18, runs on the Sunday schedule.").
- **Platforms,** by the feed's own names ("16th Street Station (EB)"), each with a link to where it is on Google Maps.
- **Whose schedule it is** and its dates, at the end too, since without script that is the only place.
- **No link to the map** until the region has one, and no section for what no feed gives: facilities, connections, fares.
- **Employee Platform** has its line and its platforms, and says trains stop there without letting riders on or off.

Its styles are written in the component, inline, so Caltrain's pages carry none of them: theirs are close to Astro's 4 KB inline limit (`scripts/motion-css.mjs`).

## The index (`/stations`, and `/sac/stations/` for Sacramento)

One screen for every region (`components/StationsPage.astro`): the region is the one its address is in ([`systems.md`](systems.md) › A region is a setting). What follows is the Bay's; [In a region under its own address](#in-a-region-under-its-own-address) says what differs.

Every station of the six systems, by system and then by line, as links in the HTML. `lib/stationsList.ts` makes the list at build time from the network file, and `stations/model.ts` narrows it. Every figure on the page is counted from that list.

- **A system is a section:** its mark (the kit's SystemTile, never a logo), its name, how many lines are listed ("6 lines", or "5 of 6 lines" when a search or a switch leaves some out) and how many stations, each counted once, with the system's noun (`NOUN`: station, Muni's stop, a ferry terminal). Systems go in the region's order.
- **Under it, each line is one list,** first stop to last without a break: the line's colour as a dot, "Red", its count, its two ends below. The lines stand side by side, as many as fit at 270px each and one on a phone, in the map key's order. A station on three lines is in three lists. A system with one line (Caltrain) has no line head: the ends are beside its name, and the line wraps into the same columns. Caltrain's is in the schedule's order, which has Stanford; the network file doesn't.
- **Stops on no line's list** end their own system's section as "Other stops", with why: "Each line lists its stops one way. These are served only on the way back, or by some trips." A list is one trip's stops ([`../data/network.md`](../data/network.md) › Lines). In the feed of 2027-01-02 they are 12 of Muni's: 11 only the return trip calls at, and Ulloa & Lenox, which only short runs do. The network file doesn't say which line each is on, so neither does the page.
- **A row** hangs on its line: the name without the feed's "BART" or "Station" after it, the marks of the other systems to change to, this system's other lines here as dots (five to a row), and Caltrain's "Zone 2" or "No regular service". Its own system's mark is on the section's head only. What marks and dots say is also said in words for a screen reader, its system first. A press opens the station's pane (below). The row is still a link, to Caltrain's own page or to the Lines view at that stop (`/map/lines/?stop=`), for a new tab and for no script.
- **Chips:** All and the six systems, one chosen at a time, each with how many of its stations match the search. A system with no lines this week is disabled and says so. On a phone the row scrolls sideways.
- **The card of lines** hangs from the chip of a system with several lines: a switch a line, "All on", "All off". In: a mouse resting 150 ms on the chip, a press, or Down from the chip. Out: the mouse leaving chip and card, a press or focus elsewhere, Escape, a scroll of more than 12px. On a short or zoomed screen a press or Down first brings the chip up, so the card fits above the tab bar; a scroll that only shows a focused switch doesn't close it. By touch a tap elsewhere closes it and does nothing else, and so does a second tap on the chip. It is the one place a card opens under a resting pointer (the owner, 2026-12-30). The switches hold for the visit and aren't stored.
- **The search bar** ("Search stations, stops and places") narrows by name in every system, accents and marks folded, and marks the letters that match by weight and an underline. The count is beside it ("36 of 298"); a phone shows it on the chips instead. The system's name or "station" may be typed beside the name ("millbrae bart"). Enter follows the row's link when one is left, or several at one place (Millbrae: Caltrain's); places that only share a name (two Civic Centers) open nothing.
- **Shunt** is how all three narrow it: what leaves Departs, the rest Carry, what joins Arrives. Only rows near the screen move. Figures swap at once.
- **Nothing left:** "No station matches “xyz”", or "Every line here is switched off" with a button that switches them back on.
- **Without script** every group and row is there, the form GETs `/stations?q=`, and there are no chips, card or "Near me".

### The pane

One station beside the list, photo first (`stations/StationPane.tsx`, the kit's Sheet with `scrim` and `size="wide"`). It isn't a page: other systems' stations have none. Chosen by the owner on 2026-12-30; the boards are in [`../design/stations/`](../design/stations/README.md), 5 to 8 and 11.

- **Opened by a plain press on a row.** A modified or middle click, and no script, follow the link. From 900px it is 480px wide on the right; below, a full-height sheet. Behind it a scrim: the page is covered, inert and doesn't scroll.
- **Its address is `/stations/?station=<id>`,** which opens it too. A row adds one history entry, and Back, Close, Escape and the scrim all go back over it. Another station opened inside the pane takes that entry's place, so Back still closes in one press. Opened at its address, closing leaves `/stations/`. An address that names no station is put right.
- **Focus** goes to Close, stays inside, and returns to the row. Changing station puts it on the dialog, which has the new name.
- **What it knows** is one file a station, `/stations/pane/<system>/<slug>.json`, made at build time by `lib/stationPane.ts`. Its code is a chunk fetched as a row is about to be pressed, so the page's first script holds neither.
- **Nothing is asked of another site when it opens:** no map embed, and the photos are Caltrip's own copies.

In order:

1. **The bar:** the system's mark and name, and Close.
2. **The photo,** 16:9, its credit on its lower left. All of Caltrain's stations and BART's Embarcadero have one; a station without one starts with its name, as does one whose photo can't be fetched. Which pictures, and how one is added or taken down: [`../facts.md`](../facts.md) › Station photos.
3. **The name and its tags:** "Zone 2", "Express stop", "No regular service", "4 lines", "Change for BART".
4. **Caltrain: "Plan from here", "Plan to here",** then the alerts that name the station, then **Departures:** the next three trains each way from the board's own window, 511's word over them, with the board's live label and source line, and "Full board". Trains that have left aren't among them. Cancelled ones aren't either, and are named under the rows ("Cancelled: train 151 at 6:24 PM.") when they would have left before the last row shown. A direction with none says what the board says, or "No northbound trains are running in the next 90 minutes" when 511 has cancelled them. Stanford has no Plan links and says "No regular service". The live stream is open only while the pane is.
5. **Every other system: "Lines here",** each with its colour and two ends, and "Caltrip has no departure times for BART yet." The repo holds no stop times for BART, VTA or Muni; WP25's `stop/<id>` view would bring them. One of the "Other stops" has no list and says why: each line lists its stops one way, and this one is served only on the way back, or by some trips.
6. **Connections:** the nearest station of each system to change to, as a button that opens it in the pane with the lines it has; then Caltrain's buses and shuttles as on its page. A route card for a system that has a button isn't said twice.
7. **Find it:** Google Maps, Apple Maps, the coordinates, and the platforms on the live map or the stop on the Lines map. A picture of the place goes above the links once the owner chooses one ([`../roadmap.md`](../roadmap.md) › Waiting on the owner).

**While it loads** the bar is there at once; if the file takes more than 300 ms, the name and a skeleton. **When it can't,** or hasn't in six seconds, "Station details need a connection the first time." and the row's own link; the next opening tries again. A timetable that can't be fetched says the same inside Departures and leaves the rest. If the pane's code can't be had, the row's link is followed.

**Motion:** Doors from the right (from below on a phone), the scrim Rolling with it. The row's name Carries to the title. The sections don't stagger in: their times are figures. Reduced motion: it is simply there.

### In a region under its own address

`/sac/stations/` lists SacRT's two lines and 55 stations from Sacramento's network file.

- **One system, so no chips,** and no card of lines: they show from two systems up. The count stays in the search bar on a phone, since no chip has it.
- **Places and "Near me"** work as in the Bay, against Sacramento's own gazetteer and stations: a card lists the three nearest SacRT stations and no Plan links, and a far place is "A long way from SacRT light rail." A region with no gazetteer (`has.search`) has neither, and its search finds stations only.
- **A row's link** is the station's page, as Caltrain's rows' are, and the pane links there too ("The whole day").
- **The small print** names the feed: "Stations, lines and times from Sacramento Regional Transit’s GTFS, version January_2027, for January 3 to April 3, 2027."

**The pane's Departures** (`stations/PaneSchedule.tsx`) are for any system whose published timetable Caltrip has and whose live times it doesn't. Caltrain's pane keeps its own part.

- **Each line each way,** "Blue to CRC", with the next three trains: the time, where that train ends (it can be short of the line's end), and the minutes to it. A train shows through its own minute. Trains after midnight belong to the night before, as the schedule has them.
- **Above them, whose times they are:** "From SacRT’s published schedule, January 3 to April 3, 2027."
- **The day's service is the calendars',** holidays included: "Today runs on the Sunday schedule." (Monday, January 18, 2027). After the last train, "No more trains today" and "Next: Thursday 4:02 AM, to CRC.". Outside the feed's dates the pane says so, and shows no train as today's.
- **A line that leaves one way only** (a downtown stop with one platform, the end of a line) says so: "Gold trains run only to Sacramento Valley from here."
- **What it lacks:** "Caltrip has no live data for SacRT yet, and no fares for it.", with a link to SacRT's own fares. Never "No live data right now", which means an outage. No track, delay or Plan button.
- **Employee Platform** is listed, and its pane says "Trains stop here without letting riders on or off, by the published schedule."

The times are one file a station, `/sac/schedule/<system>-<station>.json` (`lib/stationSchedule.ts`), about 1.3 KB gzip at most, cut at build time from the region's trips. `stations/scheduled.ts` reads it. The service worker keeps the last four, as it does Caltrain's; the pane's own file isn't kept, in either region.

### Places

Data and the rule for which stations a card lists: [`../data/places.md`](../data/places.md).

- Up to five places under the station matches, best first; among equals, one within reach of the line ranks above a far one. Places that would list the same stations share one card, with a range of distances.
- A card lists the three nearest Caltrain stations with straight-line distances, and "Plan from here" / "Plan to here" for the nearest. Past 5 miles: "A long way from the Caltrain line."
- BART and VTA light rail stations are plain text with a distance: no links, times or fares. No travel times anywhere.
- Sources in small print under the cards.
- In a region without a main railway a card lists the three nearest of all its stations, as links to them. Plan links show only where the region has a planner.
- Nothing found, and more than one region to name: the sentence under "No place matches either" ends "Caltrip covers the Bay Area and Sacramento." The regions named are those the switch offers and the page's own, so no Bay page names an unlisted one.
- If the data can't load, station matches still work and one line says "Places need a connection the first time." A failed load is tried again on the next keystroke.

### Near me

A script-only button in the search bar. It asks only on click, and the position stays on the device and is saved nowhere. While asking it is `aria-disabled`, not `disabled`, so focus stays. One `role="status"` line has the result, or words for refused, unavailable, timed out, unsupported and offline: a failed file load is the network's doing, not the device's.

**Outside the region** (off its box, and more than 5 miles from every station of its own) no station is listed: "None of these stations is near you. Caltrip covers the Bay Area and Sacramento." Where the position is in another of those regions, a link under it goes to "Stations in the Bay Area". In the region's box but far from its stations, the nearest are listed with the far note, as before.
