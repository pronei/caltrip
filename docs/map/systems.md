# Map: zoom, systems, lines and traffic

Part of [`../map.md`](../map.md).

## What shows at each zoom

Bands (`camera.ts` › `band()`): **far** under 10.6, **middle** 10.6 to 12.5, **near** over 12.5. The default Bay framing is 9.5 at 1440×900 and 8.74 at 390×844, both far.

| | far | middle | near |
| --- | --- | --- | --- |
| Caltrain stations | by rank | by rank | all marked and named |
| other systems' stops | by rank | by rank | by rank; all from 13 |
| one system on (not Caltrain) | on their own lines, by stop spacing | the same | the same |
| system names along the lines | yes | yes | no |
| Caltrain trains | chips on a wide screen; dots on a phone, a chip for the picked one | chips | chips |
| other lines beside Caltrain's | on it | on it | nudged 4px off it |
| bus corridors (one station's) | no | no | up to two, dashed, with stops and names |

### Stations by rank

Rank comes from the data ([`../data/network.md`](../data/network.md)): 0 a place to change, a line's end or where lines part; 1 a Caltrain Express stop or another system's busy station; 2 the rest. `labels.ts` › `SHOW_FROM` is the one table ("always" is zoom 8):

| | Rank 0 | Rank 1 | Rank 2 |
| --- | --- | --- | --- |
| Caltrain mark | always | always | 9.5 |
| Caltrain name | always | 9.5 | 11 |
| Other systems' mark | 9.5 | 11 | 12 |
| Other systems' name | 10.6 | 12 | 13 |

- **Zooming in only ever adds.** No name shows before its mark, no rank before the one above it.
- **One system on** (not Caltrain) shows by stop spacing (`soloRow`, `SOLO_SPACING_PX`): rank 0 always; rank 1 marked when the system's median stop gap is 24 px on screen, rank 2 at 40 px; their names at 40 and 80 px. Nothing waits past zoom 13 (names 14).
- **Names never overlap.** The better rank wins; between systems Caltrain's names win.
- Stations are pushed again only when the zoom crosses a threshold (`stageOf`). Marks and names are symbols, so they fade in over the Roll.
- The sheet always lists every Caltrain station.

### Caltrain's station marks

The kit's ConnectionMark as an image per kind and theme: white with an ink ring, heavier for an Express stop, one arc per rail or ferry system a rider can change to there (whether or not that system is switched on). The systems are also named under it in words. A device's older copy of the network file, with no ranks or spacing, falls back to a place to change, then Express, then the rest.

## Systems

Caltrain, BART, VTA light rail, Muni Metro, ferries, and regional rail (ACE, Capitol Corridor).

- **Switches:** the four rail systems start on, ferries and regional rail off. The choice is kept on the device (`caltrip.mapSystems`), never in the address; bad storage gives the defaults. A system with no lines this week is "Not in this week's data" and can't be switched on. Every system may be off, Caltrain included.
- **Status line** (`role="status"`, in the page from the first render, `cardWords.ts` › `setStatus`): with one system on, that its lines are in their own colours; with none, "Every system is off. The map shows streets and water only."
- **"Show the usual systems"** (`pane/Usual.tsx`) shows when the set isn't the usual four, or, in the Bay and Lines panes, when any line is off. The Area's chips judge by systems alone.
- **The count** rides on the phone's Systems button when the set isn't the usual one ("Systems · 5 of 6"; the count alone under 460px, its name unchanged), and on the pane's button while the pane is away.
- **Zero positions isn't zero running.** A system on with a fresh feed and no positions says "On · no positions from 511 right now" (BART: "no trains in BART’s stop times right now"), never that nothing runs. Ferries and regional rail add the next timetabled departure when the service sends `nextAt` and it is still ahead.
- Switching off the picked train's system lets the train go and says so once.

### What the page may say about a feed

`words.ts` › `systemNote`, `lib/live.ts` › `heardFrom`:

| state | words |
| --- | --- |
| positions from a feed | "19 trains · positions from 511", "42 trains · estimated from BART's stop times", plus "· not current" when late |
| still connecting | "Getting live data…" |
| 3 s with no answer, or failed first | "Live data hasn’t reached the page yet" |
| answered without that system, or no live service | "No live data right now" (lines stay, trains go) |
| a view over 10 minutes old | "Live data is more than 10 minutes old" |
| a replay | "replayed recording, illustrative" |

Never say a silent feed "sent nothing" or "had none": the service also marks a feed stale when it rejects its latest response.

### The live label

In the header, in short words below 600px. What it is on every screen: [`../screens.md`](../screens.md) › Where the data comes from.

- The label's state and age are the first system's that is on. The card has a row for each system that is on: who gives its places, its `systems[].asOf`, and how often it is asked when that is over a minute ("checked every 2½ min").
- A row is late when the service says so, the connection is lost, or the view is set aside ([`trains.md`](trains.md) › Where the trains come from). A late Caltrain row says the timetable places its trains; another system's, that none are drawn until its feed reports again.
- Traffic has no row: its source and age are under its switch.
- A press outside the open card only closes it and doesn't reach the map.

### Colour and shared track

These rules are the map's; Lines has its own ([`lines.md`](lines.md) › Colour).

- **Two or more systems on:** one colour per system (`system-*` tokens, ferries dashed) with its short name along the lines.
- **Exactly one on:** the agency's own line colours (the system's token where none is published), 5px apart on shared track in the key's order (`network.ts` › `byKeyName`), a line that runs the other way taking the other hand (`server.ts` › `soloPlaces`), each on a 1.5px casing in the theme's ink. This follows the switches, never what is in view. Caltrain stays `ink`.
- **Stations with one system on** (`soloStops.ts`): one dot per line that stops there, on that line's own point, drawn as short pieces of line so they keep the lines' offset. Touching dots read as one bar. They don't fade in.
- **Beside Caltrain:** within 150 m of its track a line is nudged 4px to the side it runs on, in the near band (`server.ts` › `sideOf`).
- A stop's two platforms are one station and one mark. The 12 Muni stations on no line's list sit on the lines within 60 m, or keep the plain stop mark.

### The Key

One card under the system cards (`pane/systemKeys.tsx` › `legendFor`): a group named "Key" holding, per system switched on and in the cards' order, its train marks, its stop marks and how often it is asked. It shows only marks a system can ever have (BART's are always estimated; only Caltrain's can be the timetable's). With none on it says so in words. Without script it lists the usual four, each ending "Live positions need script." The separate train key is about freshness only. Train marks and stop marks are never one list.

## A switch for every line

An opened system card holds one Chip per line, in the network file's order, named as riders say it (`lineLabel.ts`), heard as "BART Green line, shown" / "hidden". Caltrain, with one line, has none.

`lineSwitch.ts` › `switched` is the one rule for both kinds of switch:

- a line off leaves the rest; the system's last line off switches the system off and forgets its lines;
- a line on while its system is off switches the system on with that line alone;
- a system's switch gives all of its lines, or none.

Lines switched **off** are kept on the device (`caltrip.mapLines`, ids), so a line the data gains later starts on. A line off takes with it its name, trains and the stations only it serves, on the map and on Lines, and lets its picked train go, said once. Bay never re-frames for a line. A card counts lines first: "5 of 6 lines · 34 trains · …". The rule, the chips and their words load after hydration (`lineParts.ts`); until then every line is on and no card has a disclosure.

## Traffic

A switch under Roads (`TrafficRow.tsx`): "Slow roads, cars only", "From TomTom". Off at first, kept on the device (`caltrip.mapTraffic`).

- The page asks only the live service (`/traffic`); no rider's browser talks to TomTom. With no live service the switch is disabled: "Traffic needs the live service". Service side and TomTom's terms: [`../live-service.md`](../live-service.md) › Traffic.
- Only motorways and major roads under 75% of free flow, in four steps named in the key: Slower than usual (under 75%), Much slower (50%), Crawling (25%), Closed. `traffic-1` to `traffic-4`, 2, 3, 4.5 and 4.5 px, Closed dashed. A heatmap glow in the far band gives way to the lines between zoom 10.6 and 11.5.
- It never dims a transit line. "Traffic © TomTom" (the file's own attribution) shows while it is drawn, with the age under the switch.
- 503, 404 or no answer: "Not available right now"; the switch still works. A built site treats a replayed file as unavailable; the dev server labels it illustrative.
- One request when switched on, then one every 60 s while on and visible, whatever the answer.
