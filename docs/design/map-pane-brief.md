# Design handoff: the map's side pane

For Claude Design, working in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back specs and states, not edits to the published system.

## The ask

Design the pane that sits beside the new live map on desktop and is the bottom sheet on a phone. The map itself is designed (`docs/superpowers/specs/2026-11-24-map-rework-design.md`, mockups in `docs/design/map-rework/shots/`); the pane in those mockups is a placeholder. Two things the owner asked for by name:

1. **Express stops must be easier to tell from other stops in the pane's station list.** Today the only difference is a slightly heavier mark.
2. **The key to the trains and the key to the stations are two keys, kept apart.** Today one legend mixes them.

## What the map is now

A free map of the Bay: drag, pinch, turn. Caltrain is the thick ink line; BART, VTA light rail and Muni Metro are drawn as coloured lines, ferries and regional rail are a switch away. Zooming in on a Caltrain station snaps to it and the pane becomes that station's. A train can be picked and followed. A traffic layer for slow roads can be switched on. Mockups: `01-bay-desktop.jpg` (the pane as placeholder), `05-area-millbrae-phone.jpg`, `06-bay-phone-dark.jpg`, `08-what-the-marks-say.jpg` (every mark's meaning).

## Who and when

A rider on a phone on a platform or a train, one-handed, glancing: where is my train, what can I change to here. On desktop, someone planning: a wide window, the pane always open beside the map. Most visits are a few seconds.

## What the pane holds

**On the Bay view, top to bottom** (the order is a proposal; change it if a rider's first question is better served another way):

1. **The picked train**, only when one is picked: service and number, where it is in words ("between Hillsdale and Belmont"), next stop and time, delay, how its place is known ("reported 40 seconds ago"), a link to its Ride page, and a way to stop following. A train of another system gets one line and no link. A picked train that isn't running says so.
2. **Systems**: six rows (Caltrain, BART, VTA light rail, Muni Metro, Ferries, Regional rail), each with a swatch, a count and source ("38 trains · estimated from BART's stop times", "No live data right now"), and a switch. When exactly one system is on, its row also lists its line names with their own colours.
3. **Traffic**: one switch ("Slow roads, cars only"), its age and source when on, and a four-step key (Slower than usual, Much slower, Crawling, Closed).
4. **Trains now**: every Caltrain train as a row a rider can choose, said in words ("Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago"). This is also how a keyboard or screen-reader user picks a train.
5. **Key: trains.** Just reported; report getting old; estimated from stop times; from the timetable; the train you picked; and Local, Limited, Express.
6. **Key: stations.** Stop; Express stop; a place to change (one other system); a place to change (several).
7. **Stations**: the 30 on the line, San Francisco to Gilroy, each a link to its Area view, with its mark, whether it is an Express stop, and the systems it connects to ("Millbrae · BART").
8. Where the data is from, and the one unofficial line.

**On the Area view** (snapped to a station): the station's name and facts; any notices; **next departures of each connecting system** (up to four rows per system: line name with its colour, destination, time, and one source line per system: "Live from 511", "Estimated from BART's stop times", "From the timetable", or "No live times right now"); Caltrain's trains near the station; bus connection cards (no times); the picked train as above.

**On a phone**, a row of system chips sits over the map above the sheet, so a system can be switched without opening it.

## Rules from the system (non-negotiable)

- **Tokens only** for colour, type, spacing, radius and shadow. Two themes, Daylight and Railroad Earth; design both. New colours already decided: one per system (BART blue, VTA violet, Muni ochre, ferries navy and dashed, regional rail green; Caltrain is ink) and a four-step traffic ramp from amber to oxblood.
- **`signal` (Caltrain red) has three jobs only:** Express service, the primary action, the now line. It doesn't mean selected, picked, or congested.
- **Colour never carries meaning alone.** Express, a system, a traffic step, a picked train, a stale feed: each has a word or a shape as well.
- **Type:** Archivo for everything read; Overpass Mono with tabular figures for anything scanned (times, train numbers, counts).
- **Touch targets at least 44px;** text 4.5:1 on its ground in both themes.
- **Real elements:** switches are switches, the trains list is buttons, stations are links. Full keyboard use and a visible focus ring.
- **Motion** uses the system's verbs; the sheet Arrives and Departs; figures never fade; nothing loops in the pane; every animation has a reduced-motion twin.
- **No agency logos or wordmarks.** Systems are named in type and drawn as swatches.
- **One fact once.** A count in a system's row is not repeated in a heading. Don't add content to fill the pane.
- **Data honesty:** every position and time says where it came from. A system with no live data says so in its row; it is never dressed up.
- **Weight:** the map page's first script is capped at 70 KB. The pane is server-rendered and should need almost no script of its own: no virtualised lists, no charts.

## States to design

- Bay view: nothing picked; a Caltrain train picked; another system's train picked; a picked train that isn't running.
- Systems: all default (four on, two off); one system on (line names listed); a system with no live data; a system missing from this week's data (disabled); everything off.
- Traffic: off; on and fresh; on and 14 minutes old; unavailable.
- Trains now: about 20 trains (evening peak); none (3 AM).
- Stations list: a plain stop, an Express stop, a place to change with one system, with three (San Jose Diridon), Stanford (event-only).
- Area view: Millbrae (BART live), San Jose Diridon (VTA live, regional rail from the timetable), Palo Alto (no rail connections; buses only), a station whose connecting feed is silent, loading.
- Phone sheet at peek, half and full height, with the chip row; desktop pane at its one width.

## Sizes and themes

390×844 (sheet at each height, with the chips) and 1440×900 (pane beside the map), each in both themes.

## Hand back

- The pane as Design System cards: each state above, named, in both themes.
- The Bay view and the Area view at each size, on the map.
- A short spec: measurements in tokens, the order and why, the keyboard map, what a screen reader hears moving through the pane and when a train is picked, and the motion for the sheet's heights and for a picked train appearing.
- Your decisions on the open questions, each in a sentence.

## Open questions for you to settle

1. **How should an Express stop read in the station list?** The word, a heavier mark, weight of the name, a grouped or indented line drawing down the left edge (the kit has `RouteMark` and `LineStrip`), or some of these together. It has to work in one glance and without colour.
2. **Where do the two keys live?** Always open at the foot of the pane, each folded under its own heading, or beside the thing they explain (the train key with Trains now, the station key with Stations)? They must stay separate.
3. **At peek height on a phone, what are the one or two lines the sheet shows?** The picked train if there is one; otherwise what?
4. **Is "Trains now" a list of 20 sentences, or grouped by direction?** Riders think northbound or southbound first.
5. **Do the system chips over the map earn their place on a phone**, or do they crowd it and belong only in the sheet?
6. **Does traffic belong with Systems** (it is another layer to switch) **or apart** (it isn't transit)?
7. **On the Area view, do connecting systems' departures come before or after Caltrain's own trains?**

## Facts you can rely on

30 stations with regular service on the line (Stanford is event-only), in six fare zones. Express stops are flagged in the data. Places to change, from the data: San Francisco (Muni Metro), Millbrae (BART), Mountain View (VTA light rail), San Jose Diridon (VTA light rail, and ACE and Capitol Corridor if the feed has them), and others the weekly data build finds within 450 m. Caltrain publishes positions; BART publishes expected stop times only, so its trains are always estimated. About 20 Caltrain trains run at the evening peak; BART and VTA together can add a couple of hundred marks to the map, which is why only Caltrain's trains are listed in the pane. Bus connections have no live times. Nothing else about a station (parking, elevators, bikes) has data behind it: don't design for it.
