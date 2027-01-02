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
| 3 | [WP39 Sacramento's data](roadmap/wp39-sacramento-data.md): SacRT's light rail read into a region's files; 55 stations from 104 platforms; a weekly refresh that needs no key | not yet created | now |
| 4 | [WP40 Regions in the site](roadmap/wp40-regions-in-the-site.md): a region as a setting, the switch in the home bar, Sacramento's home at `/sac/`, unlisted | not yet created | WP39 |
| 5 | [WP41 Sacramento's stations](roadmap/wp41-sacramento-stations.md): every station by line at `/sac/stations/`, with scheduled departures in the pane | not yet created | WP40 |
| 6 | [WP42 A page for each Sacramento station](roadmap/wp42-sacramento-station-pages.md): the station page made a shared page | not yet created | WP41 |
| 6 | [WP44 Sacramento's basemap and place search](roadmap/wp44-sacramento-basemap-places.md): tiles and the gazetteer by region; "Near me" on Sacramento's Stations | not yet created | WP41 |
| 7 | [WP43 Sacramento's station photos](roadmap/wp43-sacramento-photos.md): each picture looked at and described; the set reviewed by the owner | not yet created | WP42 |
| 8 | [WP45 The map takes a region](roadmap/wp45-map-takes-a-region.md): `/sac/map/` with Sacramento's lines, stations and key; the map without a main railway | not yet created | WP44, and WP25 and WP27 merged |
| 9 | [WP46 Trains from the schedule on a region's map](roadmap/wp46-scheduled-trains.md): SacRT's trains placed from its timetable and labelled so | not yet created | WP45 |
| 10 | [WP47 Sacramento's Lines view](roadmap/wp47-sacramento-lines-view.md): a layout per region, Sacramento's drawn and checked | not yet created | WP46 |
| any time, then 10 | [WP48 Sacramento live](roadmap/wp48-sacramento-live.md): a recording of SacRT's feeds first; the rest on the owner's ruling | not yet created | the recording: now. The rest: WP46 and the owner's ruling |
| last | [WP6 Release check](roadmap/wp6-release.md): publish the Design System, canvas parity, every route | #72 | held by the owner until there is "substantial work to be designed first" |

WP25 and WP27 share `islands/BayMap.tsx` and the kit's Sheet; whoever merges second rebases. WP25 meets the Lines view at `?stop=`: until it lands, the Lines pane's own station card stands in.

WP39 to WP48 are one piece of work, regions in the site with Sacramento as the first outside the Bay ([`superpowers/specs/2027-01-02-regions-design.md`](superpowers/specs/2027-01-02-regions-design.md): what the owner decided, the calls made, what was left out). One set of screens serves every region; the Bay stays at the root and Sacramento is under `/sac/`. Sacramento's pages are unlisted until the owner lists the region, which is also when the Bay's pages gain the region label and the switch. WP45 and WP46 edit `islands/BayMap.tsx`, so they follow WP25 and WP27. WP47 and WP48's live half both change how trains reach the screens; whoever merges second rebases.

WP33 to WP36 are one piece of work, Now for six systems ([`roadmap/now-systems.md`](roadmap/now-systems.md): what the owner decided, the calls made, what was left out; sketches in [`design/now-systems/`](design/now-systems/README.md)). All four start from `main` at once and each owns its files outright. They meet in three places, each named in the briefs: the action links on Now that WP33 restyles and WP34 moves (both write the class `ct-more`); two lines of `pages/index.astro` that WP35 adds to WP34's page; and the list of files WP33's new style test skips until their owner merges. Whoever merges second rebases, and any order leaves `main` right.

**Leftovers of finished work** (issues still open):

- #239: what a tap on a dimmed shortcut does on iOS Safari is unchecked; Firefox and WebKit aren't in `playwright.config.ts` (they need a machine with root). Its other boxes are done.
- #241: every box is done; it can be closed.
- #263: `pnpm verify` now measures a build with the live URL. What remains is measuring `/map/` with the Sentry DSN set: the deploy's inline Sentry loader is in no measured build.

**The next network refresh can fail the diagram check again.** The builder takes a line's stops from its longest weekday trip, and only the 06:25 Oakland & Alameda ferry calls at Main Street Alameda (#277). Taking the longest trip over every sampled day would hold it steady; that needs a real feed run.

## Waiting on the owner

- **After WP44 merges:** run `tiles` for Sacramento, so production has its basemap before the map is listed.
- **Listing Sacramento:** one value, yours to flip. Suggested with WP45.
- **The live recording's verdict** (WP48): the thread posts what two weekday hours of SacRT's feeds held; you say whether light rail is in them.
- **Sacramento's photos and Lines layout:** both are made by their threads and looked at by you on the PR's preview.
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
- **The map picture in the station pane.** You asked for "a mark on google maps preview", "lightweight and tasteful". The pane ships links and coordinates, with the picture's place above them. Two ways, A recommended:
  - **A. A still of Caltrip's own basemap** with the station's mark, one for each theme: no script, and nobody else hears about it. It needs a tool that draws 298 stations twice and somewhere to keep about 600 small pictures (R2, beside the tiles).
  - **B. Google's static map:** one image with a pin. It needs a Google key in the page, a bill past the free allowance, and sends each rider's address to Google on every open.
- **Station photos** ([`facts.md`](facts.md) › Station photos). Two calls stand until you change them: a train in its operator's colours may be in a picture, and a picture whose subject is a recognisable person is not used. And if the photo tool is to carry a contact, which Wikimedia asks automated clients for, say which; it runs by hand without one.

## Decisions in force

| | |
| --- | --- |
| Regions | one site for the Bay Area, Los Angeles, San Diego and Sacramento; rail only; nothing that connects regions (no Amtrak); the planner later, with its own design; traffic stays in the Bay; LA Metro waits for feed access (2027-01-01) |
| Region addresses | the Bay stays at the root; a new region lives under its id (`/sac/`). One set of screens with the region as a setting, never a second copy of a screen (2027-01-02) |
| SacRT's data | its licence accepted by the owner, 2027-01-02 ("I accept SacRT's terms"): the data may be used, reproduced and redistributed; SacRT's trademarks are never used with it, so SacRT is named in plain text and no logo is drawn; the licence can be withdrawn without notice, and if it is, Sacramento's data comes down |
| Sacramento | first outside the Bay: home, stations with scheduled departures, station pages, photos, the map and the Lines view. Live only if SacRT's feed carries light rail; otherwise it ships on the schedule and says so (2027-01-02) |
| Hosting | the live service on Fly.io, one Machine in `sjc` (D1, [ADR 0001](adr/0001-live-hosting.md)) |
| Script budget | first script, gzip: 90 KB on map pages, 45 KB on every other, a hard gate ([ADR 0002](adr/0002-island-runtime.md), 2026-12-26). D2's older rule, that no page grows by more than 2 KB in one change, is a promise reviewers check, not a gate; the owner relaxes it case by case |
| Station pairs | one static JSON file per origin, filtered by destination (D3) |
| Agency logos | never. A system is told by its colour, its vehicle glyph and its name |
| Design System | published once, by WP6 |
| Not on the map | the camera following a train; live buses or bus times; planning a trip across systems; station pages, boards or fares for the Bay's other systems (a station of theirs opens as a pane on Stations, not a page). Sacramento's stations have pages and scheduled departures, since SacRT's stop times are in the repo; no fares |
| Map lists | in the Lines view's strip, not inside the system cards (WP26 withdrawn 2026-12-13) |

## Sizing rules

- **A package is a vertical slice.** It owns every layer it needs; a kit prop addition ships in the same PR, in its own commit.
- **Aim for 1,000 to 2,500 changed lines** and one verification pass at the end, with a commit per milestone.
- **Finish your own leftovers** under about an hour. Open an issue only for another package's paths or the owner's.
- **Never stack.** One branch from `main`, one PR to `main`.

## Next, not yet cut

- **The map picture in the station pane.** Waits on the owner's choice (above).
- **Photos for other systems' stations:** one line each in `tools/photos/stations.json`, chosen by a person ([`facts.md`](facts.md) › Station photos). BART's Embarcadero has the first.
- **Caltrain's lists in its own card:** the owner's "eventually".
- **A phone version of the line at a glance.**
- **Departure boards for BART, Muni and VTA.** The repo has published stop times only for ferries and regional rail, so it starts with a data package. Until then a system's page on Now is an overview and says so (WP35). The station pane lists another system's lines and no times for the same reason; its seam for times is WP25's `stop/<id>` view. Ferry and regional-rail times exist in the repo, but a board for them in the pane is its own piece of work.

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
