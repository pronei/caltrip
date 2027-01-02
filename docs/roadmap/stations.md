# Stations, for every system: the list by line, and a pane for each station

Asked for by the owner on 2026-12-29; the direction was chosen on 2026-12-30 from a canvas of mockups. The list (WP37, #293) is built: [`../screens/stations.md`](../screens/stations.md) › The index says what it is now, and wins where this differs. The pane (WP38) is not. The two packages under "How it splits" each have a brief in this folder, with its plan at its foot. Delete this file when the second of them merges, moving anything still true into `docs/screens/stations.md`.

Lines marked **(owner)** are the owner's decisions, in their words or confirmed by them. Lines marked **(call)** were filled in by the author and are open to correction. Values marked *start* are starting points to tune by eye during the build.

Sketches: the canvas [Stations overhaul](https://claude.ai/artifact/UujfN5Q4cWq6NcJ8iZSzAq), exported to [`docs/design/stations/`](../design/stations/README.md). Boards 1 to 4 are the list on desktop (by line, the line card, lines switched off, a search), boards 5 to 8 the pane (Millbrae, a BART station, dark, every section), boards 9 to 11 the phone, board 12 the motion. Boards 13 to 16 were not chosen. Every board but 12 is one live prototype, `source/Main.dc.html`: read it for exact copy and for the states a picture doesn't show. What on the boards is illustrative is under "What the boards can't show".

## Intent

Stations lists Caltrain's 31 stations by fare zone and nothing else, while the map draws six systems. The owner asked for three things **(owner, 2026-12-29)**:

1. "All stations across each transit system listed with a logo/mark that indicates which transit system."
2. "Refine the search bar and use motion grammar to narrow down the results."
3. "Selecting a station opens a station pane from the right side of the screen with scrim", using the existing motion grammar and new grammar where needed, showing departures and connections, "a high res public image for the station", "a mark on google maps preview for them to find it (should be lightweight and tasteful)", and "any alerts for that station and other info".

This answers the roadmap's open question for "Stations: every system" (what a BART or Muni station's row links to): it opens the pane.

## Goals

1. **Every station of the six systems, by line.** Each line is a group in travel order; a station on several lines is listed under each. **(owner, 2026-12-30: "B - by line")**
2. **Each row and each system carries a mark:** the kit's vehicle glyph on a tile in the system's colour, with the system named in words beside or behind it. **(owner asked for "a logo/mark"; logos are ruled out by `CLAUDE.md`, so the mark is the one WP35 uses)**
3. **A chip for each system, and a card of line switches on a system with several lines.** On desktop the card opens when the pointer rests on the chip; on a phone a tap chooses the system and opens it. Every line is on at first. The card goes quickly when the pointer leaves or a tap lands elsewhere. **(owner, 2026-12-30)**
4. **Search narrows the list with motion:** rows that no longer match leave, the rest close up, new matches arrive. **(owner)**
5. **A pane for any station, from the right, over a scrim:** photo first, then the name, alerts, departures, connections, where it is. **(owner, 2026-12-30: "photo first")**
6. **The photo is the station's iconic one if there is one, otherwise the latest good one.** **(owner)**

## Non-goals

- Departure times for BART, VTA or Muni stations. The repo holds none, and the live service's view of one station (`stop/<id>`) is WP25's, not built. Their panes list the lines and say so. **(call)**
- Timetable times for ferry terminals and regional-rail stations in the pane. The repo has them (`network-timetables.json`), but a board for them is its own piece of work. **(call)**
- Pages for other systems' stations. The pane is not a page; `docs/roadmap.md` › Decisions in force stands. **(call)**
- Places and "Use my location" for systems they don't know today. They keep working as built. **(call)**
- A photo for every station. This ships Caltrain's and the one BART station already chosen; the rest are added a line at a time. **(call)**
- Storing the line switches, or sharing them with the map's (`caltrip.mapLines`). The map's say what is drawn; these narrow a list for one visit. **(call)**

## Anti-goals

- **No agency logo or wordmark,** on a row, a chip, a card or the pane. Bus and shuttle routes keep their dashed wells.
- **No time that isn't sourced.** The boards show "live from 511" pills on a BART station's lines; that is not built, because no time is shown there.
- **No third party is told what a rider opened** unless the owner decides otherwise: no map embed, no picture fetched from another site when the pane opens.
- **The list is not a script-only page.** Every station is a link in the HTML.

## The list

- **Order:** systems in `SYSTEMS`' order; within a system its lines in the key's order (`byKeyName`); within a line its stops in travel order. Caltrain is one line, north to south, each row saying its zone. **Grouped by system, each line one unbroken list (owner, 2027-01-02);** as built: [`../screens/stations.md`](../screens/stations.md) › The index.
- **A system's head:** its mark, its name as the `h2`, how many lines, and how many stations with the system's noun. **A line's head** under it: the line's own colour as a dot, "Red" as the `h3`, its count, its two ends ("Millbrae to Richmond").
- **Stops on no line's list** (12 of Muni's today, `docs/data/network.md` › Stations) end their system's section as "Other stops", with why, so all of them are on the page.
- **A row** is a link, at least 44px tall: the name (the system's mark is on its head only, **owner, 2027-01-02**), then where a rider can change (the other systems' marks, named for a screen reader), this system's other lines here as dots (named too), and for Caltrain "Zone 2" or "No regular service". Lines stand side by side, at least 270px each; a system's only line wraps into the same columns.
- **The count** leads the page: "298 stations, stops and terminals on six systems", from the data, never typed.
- **Fine print** under the list: "Stations and lines from 511's regional GTFS, built <date>."

## Systems and the line card

- **Chips:** "All" and one for each system, in order, each with its mark, its name and its count. One is chosen at a time; All at first. **(owner, 2026-11-27: "the default view will be all stations")**
- **A system with several lines** (BART, Muni Metro, VTA light rail, Ferries, Regional rail) shows a small chevron on its chip, and its chip says "4 of 6 lines" when some are off.
- **The card:** the system's mark and "BART lines", "6 of 6 on", then each line as a row with its colour, its name, its two ends and the kit's Toggle; at its foot "All on", "All off" and how to close it. The ferries' twelve scroll inside the card.
- **With a mouse:** the card opens after the pointer rests 150 ms on the chip, and at once on a press. Moving to another such chip moves the card there and swaps its rows. It stays while the pointer is on the chip or the card, and leaves when the pointer goes, on a press elsewhere, on Escape, or when the list is scrolled.
- **By touch:** a tap chooses the system and opens its card. A tap anywhere else closes it and does nothing else; a second tap on the chip closes it too; scrolling the list closes it.
- **By keyboard:** Enter or Space on the chip chooses the system and opens the card, Down moves into it, Escape closes it and returns to the chip.
- **A line switched off** takes its group out of the list, with the search's motion. The switches hold for the visit: choosing another system and coming back finds them as they were. **(call; the owner's words are "by default … all lines are enabled")**
- **This is hover on purpose.** The map's system cards lost their hover peek on 2026-12-15. Here the owner asked for a hover card on 2026-12-30, and it is built; it is the one place a card opens under a resting pointer.

## Search

- One bar: the field, the count beside it ("12 of 298", "298 in all"), Clear, and "Near me", which is today's "Use my location" by another name. **(call)**
- A name matches where it contains the typed letters, accents folded, in any system. The matched letters are marked in the name by weight and an underline, not by colour alone.
- Places still appear under the list after the first keystroke, as built.
- Nothing left: "No station matches “xyz”" with "Try fewer letters, or another system."; with every line of the chosen system off, "Every line here is switched off" and a button, "Switch every line back on".
- Without script the form still GETs `/stations?q=`, and Enter with exactly one match opens it.

## The pane

Opened by a row. From 900px it is a panel 480px wide on the right, over a scrim; below 900px a full-height sheet. The address carries it (`/stations/?station=<id>`), so Back closes it and a link to it opens it.

In order (board 8):

1. **The bar:** the system's mark and name, and Close.
2. **The photo,** 16:9, with its credit on it. A station with no photo has no photo block. **(call; the boards drew a placeholder)**
3. **The name** and its tags: "Zone 2", "Express stop", "No regular service", "2 lines", "Change for BART". For Caltrain, "Plan from here" and "Plan to here".
4. **Alerts that name this station,** from the live service, as AlertCards. None, no section.
5. **Departures** (Caltrain): the next three each way from the published timetable with 511's changes on top, the source said as the board says it, and "Full board" to the station's page. **Lines here** (other systems): each line with its colour, name and ends, and one sentence, "Caltrip has no departure times for BART yet."
6. **Connections:** the other systems' stations a rider can change to here, each a button that opens that station's pane; then, for Caltrain, the bus and shuttle routes as on the station's page.
7. **Find it:** "Open in Google Maps", "Apple Maps", the coordinates, and the station on Caltrip's own map. The picture is under "The map picture" below.
8. **At the station:** only where there is data, so production shows none (`docs/screens/stations.md`).

## Photos

- **The rule (owner):** the lead picture of the station's Wikipedia article if it shows the station; otherwise the newest sharp picture in its Wikimedia Commons category.
- **A person picks each one** and writes its alt text. A tool then reads the author, licence and date from Commons, crops to 16:9 and writes the file. Nothing is chosen by a script.
- **Licences taken:** public domain, CC0, CC BY and CC BY-SA. The credit names the author and the licence, links the picture's page on Commons and the licence, and says "cropped".
- **(call) A train in its operator's colours may be in the picture.** The rule against logos is about what Caltrip draws; a photograph shows the place as it is. Two of the five chosen show one.
- **(call) No picture whose subject is a person who can be recognised.** One of the five has riders on a platform seen from behind; it stays unless the owner says otherwise.
- The five chosen so far are in WP38's brief, with their authors and licences.

## The map picture

The owner asked for "a mark on google maps preview", "lightweight and tasteful". Three ways, and what this plan does:

| | What the rider gets | Cost |
| --- | --- | --- |
| **A. A still of Caltrip's own basemap** with the station's mark, made ahead of time, one for each theme | Streets and the mark, in the site's own look; no script; nobody else hears about it | A tool that renders 298 stations twice, and somewhere to keep about 600 small pictures (R2, beside the tiles) |
| **B. Google's static map picture** | Google's map with a pin; one image | A Google key in the page, a bill past the free allowance, the rider's address sent to Google on each open, and Google's look in one theme unless styled |
| **C. No picture** | The two map links, the coordinates and the link to Caltrip's map | Nothing |

**WP38 builds C and leaves the picture's place.** A is recommended and is not cut: it needs the owner to choose between A and B, and for A to say where the pictures live. **(call)**

## Motion

Every move here is an existing verb, or two new compounds made of them (board 12). The owner asked for new grammar where needed. **(owner)**

- **Shunt** (new): how a list narrows. Rows that leave Depart (165 ms, 8px); then the rows that stay Carry to their new places; then rows that join Arrive (220 ms, 8px). A change that comes during it replaces it: nothing queues. Only rows near the viewport move. Counts swap at once.
- **Scrim** (new, a part of Doors): the ground behind a modal surface Rolls to `ink` at 40% as the surface Arrives and back as it Departs.
- **The pane** is Doors from the right: Arrive 24px over 220 ms, Depart in 165 ms. The picked row's name Carries to the pane's title. The pane's sections don't stagger in: its times are figures and never fade. **(call; the prototype staggers them)**
- **The line card:** Arrive 6px down from its chip in 180 ms, after 150 ms of rest; Glide to another chip; a switch's knob Rolls; the list Shunts; the card Departs in 120 ms.
- **Reduced motion:** each of these lands at once.

Lengths are *start* values, in `packages/ui/src/tokens/motion.json` where they are new.

## What the boards can't show

- Station names, lines and ends are 511's regional GTFS as the repo has it. Caltrain's departures are the published weekday timetable with the mockup's clock at 5:42 PM.
- The elevator alert on Millbrae and the two facts under "At the station" are illustrative and labelled. Production shows real alerts or none, and no facts.
- The "live from 511" pills on other systems' lines are wrong and not built.
- The map in the pane is a drawing, not a map.
- 293 of 298 stations show "Photo to come". Production shows no block.
- "Near me", "Plan from here", "Plan to here", "Full board" and "Platforms on the live map" are not wired on the boards.
- The boards are drawn with the kit as it was on 2026-12-29, before WP33's refinements: build to the refined look (sentence-case labels, links in ink).
- BART's Grey line reads "Oak to Oakland Coliseum" on the boards. `stationCase.ts` now writes "OAK"; the name is still the feed's.

## How it splits

| | Package | Starts after |
| --- | --- | --- |
| WP37, #293 | [Every system's stations, by line](wp37-stations-list.md): the list and its marks, the system chips, the line card, the search bar and Shunt | WP33 and WP35 merged |
| WP38, #294 | [A pane for any station](wp38-station-pane.md): the pane and its scrim, its sections for Caltrain and for the others, photos | WP37 |
| not cut | The map picture in the pane | the owner's choice of A or B above |
| not cut | Next departures for other systems' stations in the pane | WP25's `stop/<id>` view, or a board from the ferries' and regional rail's timetables |

They run one after the other: both own `islands/StationSearchIsland.tsx`.

## Left to the builder

- How rows wrap into columns between 960px and 1440px.
- The exact sizes of the mark in a row, a chip and the pane's bar, within 20 to 32px.
- Whether the line card's hover logic is its own hook or built on the kit's `usePopover`; the behaviour above is what is checked.
- The words of a direction with no train in the pane, as long as they are the board's.
