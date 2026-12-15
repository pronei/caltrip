# Design handoff: Lines, the Bay's rail and ferries as one diagram

For Claude Design, in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back boards, specs and states, not edits to the published system. Where you need a component the system doesn't have, draw it as a component board with every state and a spec, and say it is new.

Work on a **new canvas**, "Map: Lines". It is exported to `docs/design/lines-view/` when you are done. The Map pane canvas (https://claude.ai/artifact/Ahi3UngVgHKz2qP4Yq5krJ, exported to `docs/design/map-pane/`) holds the pane, the sheet and the parts this view reuses: match them and change none of them.

Read first: [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](../superpowers/specs/2026-12-13-map-lines-view-notes.md). Lines marked (owner) are decided. Lines marked (call) are proposals you may confirm or change; say which you changed and why. **Section 2 of the notes, the picture, is all (call). Deciding it is what this brief is for.**

## What is being drawn

A fourth view of the live map, beside Bay, Area and Station: every rail line and ferry route of the Bay as a stroke with its stops, joined where a rider can change, with nothing behind it. Trains sit on the lines. A train or a station is picked from the picture. Beside it, the pane holds one line at a time, stop by stop. It comes in three sizes of one drawing, and a rider scrolls it.

No canvas exists for any of it. Three packages wait on yours: WP30 (the diagram), WP31 (trains, picks and the strip) and WP32 (a switch for every line).

## To attach with this brief

- The notes above, and the briefs built from them: `docs/roadmap/wp30-lines-diagram.md`, `wp31-lines-live.md`, `wp32-line-switches.md`
- [`docs/design/lines-view/lines-and-stops.md`](lines-view/lines-and-stops.md): every line's stops in order, with each station's id, its rank and where a rider can change. **It is the only source for a name, a stop or a connection on your boards.**
- `docs/design/lines-view/shots/1-four-systems-ranked-stops.png` and `2-four-systems-every-stop.png`, with [`docs/design/lines-view/spike/README.md`](lines-view/spike/README.md): a layout tool's drafts. They are right about which lines share track and where they connect, and wrong about most of what a designer would care about; the README lists how.
- `docs/map.md` › Systems, › Stations by rank, › Every system's trains (what a train's mark says today); `docs/kit.md`
- From `docs/design/map-pane/`: `01-Main.png` and `13-PhoneBayHalf.png` (the frame this view sits in), `03-DeskPicked.png` and `27-PhoneOtherHalf.png` (a picked train), `32-CardsStations.png` and `35-CardsTrains.png` (today's lists), `81-CardsLines.png` (one system's lines in both themes, and shared track), `83-CardsChips.png`, `85-Chip.png` and `86-LineChips.png` (the Chip), `87-CardsLists.png` (a system's card with line chips), `90-SystemLists.png` (a train's row, a stop with its other lines), `95-CardsStationSheet.png` (a picked station's card in the sheet), `97-Spec4.png`
- The text of issues #268, #269, #270 and #236

## The network

297 stations on 31 lines. Colours are each agency's own, as the network file has them.

| System | Lines | Stations | At first |
| --- | --- | --- | --- |
| Caltrain | one, in `ink` | 30 | on |
| BART | Blue `#0099cc`, Green `#339933`, Grey `#b0bec7`, Orange `#ff9933`, Red `#ff0000`, Yellow `#ffff33` | 50 | on |
| VTA light rail | Blue `#007acc`, Green `#379400`, Orange `#cc6600`, Holly Trolley `#9c6b3e` | 59 | on |
| Muni Metro | J `#a96614`, K `#437c93`, L `#942d83`, M `#008547`, N `#005b95`, T `#bf2b45` | 124 | on |
| Ferries | twelve routes in eight colours, five of them one red (`#cc3333`); nine have two stops | 15 | off |
| Regional rail | ACE `#77297d`; Capitol Corridor, which publishes no colour | 19 | off |

Three things in that table are yours to solve: BART's Yellow on the Daylight ground (`#ffff33` on `#f3f2ee`) and its Grey on either; three Blues, three Greens and two Oranges that belong to different systems; and Muni's five lines in one tunnel beside BART's four.

## Rules that hold

- No agency logos or wordmarks.
- Colour never carries meaning alone: a word or glyph travels with it. Every line's name is written on or beside it.
- Text is 4.5:1 on its ground in both themes (Daylight and Railroad Earth). No word sits on a line's colour. Touch targets are 44px.
- Motion uses only the system's verbs (Arrive, Depart, Glide, Roll, Signal, Carry, Doors). Figures never fade. Nothing bounces. Every motion has a reduced-motion twin.
- Times and train numbers are mono with tabular figures.
- Every stop, line, name and connection is the list's. Place them; invent none. A connection is drawn only where the list says "change for".
- Train positions, counts and times on the boards are illustrative: label them.

Draw each ask in both themes. Screens are desktop 1440×900 and phone 390×844.

## The asks

### 1. The diagram's parts (WP30, WP31)

One parts board for each theme. This is the ask everything else is drawn from.

- **A stroke.** Caltrain's, in `ink` and heavier; another line's. Its weight at each of the three sizes. The gap between lines that share a run. A bend at 45° and at 90°. Two systems' lines crossing where nobody can change.
- **Colour that works.** A pale line on Daylight and a dark one on Railroad Earth: a casing, a shifted tone, or a token for each line. How a rider tells BART's Blue from VTA's and Muni's N. Whether a pattern or a mark at a line's ends does what Seoul's 2023 map does for riders who can't tell the hues apart.
- **A stop.** A plain stop; a rank 0 stop; lines of one system stopping together (two lines, and Powell's five); the end of a line; a stop that only one line of a bundle makes. A rank 2 stop at the sizes where it is only a tick.
- **A connecting station:** one mark across both systems' lines, its name said once. Draw Millbrae (Caltrain and BART), Powell (BART's four and Muni's five), Embarcadero (BART, Muni and the ferries) and San Jose Diridon (Caltrain, VTA, ACE and Capitol Corridor).
- **A name.** Size and weight by rank; level; which side; a long one ("Berryessa / North San Jose", "12th St Oakland City Center"); two that would collide and what gives way.
- **A line's own name** along its stroke, and how often it repeats.
- **A trunk**, for the whole network size: lines of one system that share a run as one stroke in the system's colour, with the lines' names beside it ("J K L M N"). Where it parts into its lines.
- **A ferry route:** a thin dashed stroke across the water, its terminal's mark, its name at the far end. The water's tone and edge.
- **A train on a line.** Caltrain's, as the kit TrainChip with its number, going each way. Another system's as a dot in the kit TrainMark's four states (reported, ageing, estimated, from the timetable). One standing at a stop. Two close together. One picked: the badge of its kind with its Signal pulse. Trains on a trunk.
- **A picked station** (the notes propose its mark turned over, ink ground), and the ring a mark wears while its row in the strip has focus.
- **The same stretch at all three sizes**, side by side: Civic Center to Embarcadero with Muni and BART, and the name of each size.

### 2. The skeleton (WP30)

One board: where everything goes. Not a finished map; the frame the build fills in.

- A grid of eight directions. Caltrain one straight upright stroke, San Francisco at the top and Gilroy at the bottom, all 30 stops on it. The notes turn the Bay about 40° clockwise to get that: confirm or change it.
- On it: every connecting station, every end of a line, every rank 0 station of BART, and the path each line takes between them. Muni's and VTA's other stops can be counted ticks.
- The Bay as one water shape. Where BART crosses under it, Market Street, the East Bay, VTA across the south, the ferries' fan from the Ferry Building, ACE and Capitol Corridor.
- Use the tool's pictures for which lines run together and in what order. Don't copy where it put them.
- **Give every placed station its cell.** In the board's markup put the list's id and the grid column and row on each mark (`data-id`, `data-col`, `data-row`), so the build reads your places instead of measuring a picture. Say the cell size in pixels at the lines size.
- Mark anything you could not place well, and say why.

### 3. One line, stop by stop: the strip (WP31)

In the 400px pane and in the phone's sheet at half and full.

- The kit has a `LineStrip`: Caltrain drawn level, stations spaced by distance, trains above and below. Say whether this is that component turned upright and given any line's colour, or a new one, and what is new for the kit either way.
- A line's stops down a stroke of its colour, evenly spaced, with trains between the two stops they are between. Board 90 lists a line's trains by destination above its stops; here they sit among them. Show how a row says which way a train is going, two trains between the same two stops, and one standing at a stop.
- Draw four lines: **Caltrain** (numbered chips, Express badges, "Weekdays only", stops that are links); **BART Green** (22 stops, ten trains both ways, its shared stops with their other lines as Chips, "change for" in words); **Muni N** (32 stops, most on the street: how a long line stays readable); **a ferry route** with two stops.
- States: loading, no trains on this line right now, a system with no live data, a train's row picked, a stop's row picked, the focus ring.
- The heading ("Green line · 10 trains") and the control that chooses the line. The notes propose a plain select grouped by system: confirm it or draw what replaces it.

### 4. The view (WP30, WP31)

- **Desktop 1440×900**, the usual four systems, at the lines size: the diagram in the map's area, the pane at the right with a picked train's card, On the map and the strip. The shortcut control with four links, "Bay, Lines, Area, Station" (today three, 264×44): its measure, and the notes' order confirmed or changed. Zoom in and out, which step the three sizes; no compass and no "Show where I am".
- The same at the whole network size and at every stop.
- **BART alone** at the whole network size, where its lines are drawn apart.
- **All six on.**
- **A train picked** and **a station picked** (Millbrae): the mark, and the card in the pane. On this view the card is never beside the mark.
- **Phone 390×844:** the sheet at peek, at half with the strip, and full; opened at San Francisco; a train picked at half. How much of the diagram a phone shows at each size, and whether the lines size is the right one to open at.
- Daylight and Railroad Earth for the desktop and phone boards at the lines size; one theme is enough for the rest.

### 5. A switch for every line (WP32)

Board 87 drew a system's card with a row of line chips that chose one line to list. Now each chip is a switch and any number are pressed.

- BART's card with all six on; with three off, its note reading "3 of 6 lines · 31 trains · estimated from BART's stop times"; BART switched off, its chips unpressed; the ferries' twelve, wrapping.
- The Chip's pressed state is turned over (ink ground, surface words). With six pressed at once, say whether that still reads as "on", or what a switched-on chip looks like in a row where most are on.
- The Bay pane in its new order: a picked train's card, On the map, "Caltrain trains now", the stations.

### 6. Rulings, on one spec board

For each, confirm the notes' proposal or give yours, in a sentence.

- **The name** "Lines", and its place second of four.
- **North is not up.** Whether anything on the view says so.
- **Lines in their own colours with every system on**, where the geographic map gives each system one colour.
- **The three sizes:** their names, what each shows, and which the view opens at on a desktop and on a phone.
- **The trunk** at the whole network size, and that one system alone is drawn apart.
- **Trains at the whole network size:** on the trunk in the system's colour, or not drawn until the lines size.
- **Motion:** changing size (the notes: the drawing swaps at once and names Roll in); a train corrected by a new report (a Glide of at most 600 ms, as on the map); a pick; choosing a line in the strip.

## Hand back

- The boards.
- One "Spec and decisions" board: measurements in tokens at each of the three sizes, the keyboard's order, what a screen reader hears for a train's row, a stop's row and a pick, and motion.
- The skeleton's cells in its markup, as ask 2 says.
- A short list of what is new for the kit: each new component or prop, with its states.
- Every (call) of the notes you changed, and why.

## After the answer

Answered and exported, 2026-12-13: the canvas is "Map: Lines", in [`docs/design/lines-view/`](lines-view/README.md) (`docs/design/README.md` › Exporting a canvas). The briefs for WP30, WP31 and WP32 are edited to name their boards and wherever the design changed a proposal, the issues with them, and the build starts from there.
