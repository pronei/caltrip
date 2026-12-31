# Roadmap

What is open, in what order, and the owner's rulings still in force. Finished packages are in git and their pull requests; the specs say what was built.

**To hand one off:** `Do issue #<n>. Read CLAUDE.md first, then the issue and the brief it names; together they are your whole brief.` Where an older issue's body and a brief disagree, the brief wins.

## Open packages

| order | package | issue | starts after |
| --- | --- | --- | --- |
| 1 | [WP27 The phone's sheet](roadmap/wp27-phone-sheet.md): Systems closes what it opened; the handle drags; the step goes both ways; a tap on the map lowers it | #247 | now |
| 2 | [WP25 A card for any station](roadmap/wp25-station-cards.md): a tap, a snap or a double tap picks any system's station, with its next departures | #232 | WP27 |
| any time | Alerts filter: by **subject** (trains, a station, an elevator, planned work), shown only with more than five alerts; the kit's Chip; drawn on board 84 of `docs/design/map-pane/` | #235 | now |
| any time | The Roads row announces its age every minute (`TrafficRow.tsx` is one polite region). Announce only unavailable, back, out of date | #243 | now |
| any time, all four together | [WP33 Kit refinements](roadmap/wp33-kit-refinements.md): headings at 650, links in ink, the active tab without red, cards as an edge and a 1px shadow, labels in sentence case, across the kit and the app | #283 | now |
| any time | [WP35 Systems on Now](roadmap/wp35-now-systems.md): the Bay Area named, a picker for six systems, a page for each of the other five, the choice kept on the device | #285 | now |
| after WP33 and WP35 | [WP37 Stations: every system's stations, by line](roadmap/wp37-stations-list.md): every station of the six systems by line, each with its system's mark; a chip for each system, a card of line switches on a system with several lines, the count in the search bar, and Shunt, the motion a list narrows with | #293 | WP33, WP35 |
| after WP37 | [WP38 Stations: a pane for any station](roadmap/wp38-station-pane.md): a row opens its station from the right over a scrim, photo first; departures and alerts for Caltrain, the lines for the rest, where to change, how to find it | #294 | WP37 |
| last | [WP6 Release check](roadmap/wp6-release.md): publish the Design System, canvas parity, every route | #72 | held by the owner until there is "substantial work to be designed first" |

WP25 and WP27 share `islands/BayMap.tsx` and the kit's Sheet; whoever merges second rebases. WP25 meets the Lines view at `?stop=`: until it lands, the Lines pane's own station card stands in.

WP33 to WP36 are one piece of work, Now for six systems ([`roadmap/now-systems.md`](roadmap/now-systems.md): what the owner decided, the calls made, what was left out; sketches in [`design/now-systems/`](design/now-systems/README.md)). All four start from `main` at once and each owns its files outright. They meet in three places, each named in the briefs: the action links on Now that WP33 restyles and WP34 moves (both write the class `ct-more`); two lines of `pages/index.astro` that WP35 adds to WP34's page; and the list of files WP33's new style test skips until their owner merges. Whoever merges second rebases, and any order leaves `main` right.

WP37 and WP38 are one piece of work, Stations for every system ([`roadmap/stations.md`](roadmap/stations.md): what the owner asked for and chose, the calls made, what the boards can't show; the canvas in [`design/stations/`](design/stations/README.md)). They run one after the other, since both own `islands/StationSearchIsland.tsx`. WP37 waits for WP33, which restyles that island, and for WP35, whose system mark it reuses. This answers what a BART or Muni station's row links to: its pane, and without script the Lines view at that stop.

**Leftovers of finished work** (issues still open):

- #239: what a tap on a dimmed shortcut does on iOS Safari is unchecked; Firefox and WebKit aren't in `playwright.config.ts` (they need a machine with root). Its other boxes are done.
- #241: every box is done; it can be closed.
- #263: `pnpm verify` now measures a build with the live URL. What remains is measuring `/map/` with the Sentry DSN set: the deploy's inline Sentry loader is in no measured build.

**The next network refresh can fail the diagram check again.** The builder takes a line's stops from its longest weekday trip, and only the 06:25 Oakland & Alameda ferry calls at Main Street Alameda (#277). Taking the longest trip over every sampled day would hold it steady; that needs a real feed run.

## Waiting on the owner

- **R2 secrets for train history.** Without the four in [`live-service.md`](live-service.md) › How each Caltrain train has run, nothing is kept across a restart.
- **TomTom's clause 11.4** before `TOMTOM_API_KEY` goes on the public service ([`live-service.md`](live-service.md) › Traffic).
- **LCP on the 2 s line** (#256, #136; the check warns over 2 s and fails over 2.5, except on `/map/`, which only warns until its 4 to 5 s is fixed): subset the two fonts (57 to 34 KB, as a new build step)? Inline each page's CSS?
- **The Lines view, on a real phone and with a mouse and pen:** scrolling, picks, the tabs, the ferries' chips; and the Key with a screen reader. Also its three open points, built as drawn: the feed's odd names ("Sfo", "Oak"), twelve Muni stops left undrawn, the uneven top of Caltrain's spine.
- **Reversing direction with motion** (`docs/design/station-picker/`, boards 15 to 21): Now's hero reverse button, and the arrows' half turn.
- **Countdowns:** boards round to the nearest minute, the hero counts on the minute, so they can differ by one.
- **Traffic's words** (#243): board 41 disables the switch while unavailable and says "may be out of date"; the build keeps the switch enabled.
- **The glance's next-stop time names no source** (`pane/Glance.tsx`), as the canvas draws it: add a short cue?
- **Ride near the end of a trip** prints the arrival time three times (next stop, "Arrive", the stop list), against one fact once.
- **Now's footer logo** sits on its own white or midnight ground: make one without a ground?
- **Production checks never recorded:** one train walked through the three Station states; the traffic layer beside a real traffic map, once its key is settled.
- **Previews' basemap:** the Pages Preview environment has no `PMTILES_URL`, so previews draw the dev tiles.
- **Real-user monitoring:** needs a Web Analytics token passed to the production build as `PUBLIC_CF_BEACON_TOKEN`.
- **511's quota:** ask for more if polls should run faster.
- **The map picture in the station pane** ([`roadmap/stations.md`](roadmap/stations.md) › The map picture): a still of Caltrip's own basemap, made ahead of time and kept beside the tiles (recommended), or Google's static map, which needs a key in the page and sends each rider's address to Google. WP38 ships the map links alone until this is chosen.
- **Station photos** (WP38, #294): what contact the photo tool's User-Agent may carry, since Wikimedia asks automated clients for one; and two calls that stand until changed: a train in its operator's colours may be in a picture, and a picture whose subject is a recognisable person is not used.

## Decisions in force

| | |
| --- | --- |
| Hosting | the live service on Fly.io, one Machine in `sjc` (D1, [ADR 0001](adr/0001-live-hosting.md)) |
| Script budget | first script, gzip: 90 KB on map pages, 45 KB on every other, a hard gate ([ADR 0002](adr/0002-island-runtime.md), 2026-12-26). D2's older rule, that no page grows by more than 2 KB in one change, is a promise reviewers check, not a gate; the owner relaxes it case by case |
| Station pairs | one static JSON file per origin, filtered by destination (D3) |
| Agency logos | never. A system is told by its colour, its vehicle glyph and its name |
| Design System | published once, by WP6 |
| Not on the map | the camera following a train; live buses or bus times; planning a trip across systems; station pages, boards or fares for other systems |
| Map lists | in the Lines view's strip, not inside the system cards (WP26 withdrawn 2026-12-13) |

## Sizing rules

- **A package is a vertical slice.** It owns every layer it needs; a kit prop addition ships in the same PR, in its own commit.
- **Aim for 1,000 to 2,500 changed lines** and one verification pass at the end, with a commit per milestone.
- **Finish your own leftovers** under about an hour. Open an issue only for another package's paths or the owner's.
- **Never stack.** One branch from `main`, one PR to `main`.

## Next, not yet cut

- **The map picture in the station pane:** a tool that renders each station on Caltrip's own basemap in both themes, and where about 600 small pictures live. Waits on the owner's choice (above).
- **Caltrain's lists in its own card:** the owner's "eventually".
- **A phone version of the line at a glance.**
- **Departure boards for BART, Muni and VTA.** The repo has published stop times only for ferries and regional rail, so it starts with a data package. Until then a system's page on Now is an overview and says so (WP35). The station pane (WP38) lists another system's lines and no times for the same reason; its seam for times is WP25's `stop/<id>` view.

## After the first release

Don't build any of it without the owner: real times for connecting operators beyond the network's systems; elevator status from BART; a Search route; Web Push for saved trips and alerts; more languages; PWA install; voice and AI, where models produce words only and every number comes from a feed.

## Known limits

- Only the map's `network` and `vehicles` views are set aside after 10 minutes. A picked train's own stream, an Area's `connections:` view and Now's glance aren't.
- A station's live departures leave out trains ending there, so none is drawn arriving at a terminus.
- An alert naming only the destination reaches a Plan row only when it also names a train.
- Before the first heartbeat a wrong device clock shows wrong countdowns.
- A line's stops come from one direction's trips, so 12 Muni stations are on no line.
- Muni's rank 1 is generous: every N Judah surface stop has it.
- A BART trip first seen at its last stop or two may be given another line on shared track.
