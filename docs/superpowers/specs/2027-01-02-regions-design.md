# Regions in the site, and Sacramento as the first one outside the Bay

Date: 2027-01-02. Status: approved by the owner, 2027-01-02, with one addition: Sacramento also gets the Lines view, station photos and station pages. Those three were written in after the approval; how each is done is a **(call)** the owner hasn't read yet (see For the owner). Nothing here is built. The packages are in [`docs/roadmap.md`](../../roadmap.md).

Lines marked **(owner)** are the owner's decisions, in their words or confirmed by them. Lines marked **(call)** were filled in by the author and are open to correction. Figures marked *measured* were read from SacRT's feed `January_2027` or from `main` at `4784305` on 2027-01-02.

## Intent

Caltrip is to be one site for riders in the Bay Area, Los Angeles, San Diego and Sacramento. **(owner, 2027-01-01)** Today it is a site for the Bay: every screen assumes the Bay's box, the Bay's six systems and, in most places, Caltrain.

[PR #302](https://github.com/pronei/caltrip/pull/302) gave `@caltrip/data` a generic core: a region, system, line, stop, trip and fare policy, a registry that already names four regions, and a reader for a single agency's GTFS. No screen uses a region yet.

This design does two things:

1. It makes a region a setting that the site's shared screens read, so one set of screens serves every region.
2. It brings in Sacramento (SacRT light rail: two lines, 55 stations) as the first region to come in through that setting.

Sacramento goes first because it needs nothing the owner has to ask an agency for. Its schedule is a public zip, and its real-time feeds answer without a key *(measured)*. Metrolink, MTS and NCTD need keys that haven't been requested, and LA Metro is skipped until the owner has feed access. **(owner)**

## Goals

1. **A region is data.** Each shared screen gets one region object and reads from it the box, the systems, the addresses, the data files and what the region has. Adding Los Angeles later means adding data and a registry entry, not a screen.
2. **The Bay's addresses and behaviour don't change.** `/`, `/map/`, `/stations/` and every other Bay address stay as they are. **(owner: "Prefix new regions only")**
3. **Sacramento at `/sac/`:** a home page, every station by line with scheduled departures, and the map with its lines, stations and trains placed from the schedule. **(owner: "Live from day one": map, station list and scheduled departures, with live alongside)** Also a page for each station, station photos and the Lines view. **(owner: "Lines view, photos or station pages - add this too")**
4. **Live data for Sacramento if SacRT publishes it for light rail.** A daytime recording of SacRT's feeds decides. If the feed carries no light rail, Sacramento ships on the schedule, every time says it is SacRT's published schedule, the pages say SacRT publishes no live light-rail data, and the live package is written so it switches on if the feed ever carries trains. **(owner: "Ship on the schedule")**
5. **Nothing of Sacramento in a Bay page's first script,** and the limits hold: 90 KB gzip on map pages, 45 KB on every other.

## Non-goals

- Planning a trip, in any region. The planner has its own design later. **(owner)** Sacramento has no Plan, no saved trip and no reminders.
- Los Angeles and San Diego. The registry keeps naming their systems as planned.
- Buses. SacRT's feed has 62 bus routes *(measured)*; none is read. **(owner: "rail only for now")**
- Amtrak, Capitol Corridor or anything else that connects regions, on Sacramento's map or lists. **(owner)**
- Fares for SacRT. Its feed has no fare files *(measured)*, so its fare policy is `none` and no amount is ever shown.
- Traffic outside the Bay. **(owner)**
- Moving Caltrain's own screens (Now, Plan, Timetable, Ride, the map's Area and platform views, Alerts) onto the generic model. They stay Caltrain's and stay at their Bay addresses. They move when the planner is designed. **(call)** The station page is the exception: it becomes a shared page (below).
- Pages or departure boards for the Bay's other systems (BART, Muni, VTA). The roadmap's ruling stands for them; Sacramento's stations get pages because SacRT's stop times are in the repo.
- Folding the two readers (`readSystem` and the 511 bundle's `readNetwork`) into one. The Bay's network keeps its own builder and its bytes. **(call, below)**
- Republishing the Design System.

## Anti-goals

These would make the work a failure even if Sacramento's pages render.

- **A second copy of a screen.** No Sacramento-only map island, station list or pane. **(owner: "Generalise the Bay's screens")**
- **Code that asks which region it is in.** A shared screen never tests `region.id === "sac"` or adds a new `system === "caltrain"` test. It asks what the region has (a main railway, a timetable, live data, a gazetteer).
- **A change a Bay rider can see** from any package before the region switch itself: a seventh system chip, a changed word, a moved control, a slower page.
- **A guessed value.** No fare, no live time and no delay that a feed didn't give. A position worked out from the timetable says so.
- **An agency's logo or wordmark,** SacRT's included. SacRT's data licence also forbids using its trademarks with the data (see For the owner).
- **Half a region in front of riders.** Sacramento isn't offered in the region switch until its stations and its map are both there.

## Constraints

- **Static site.** Astro, static output on Cloudflare Pages, HTML first, islands hydrate on view, no client router. A region can't be chosen on a server.
- **Script limits** are a hard gate (`apps/web/scripts/script-size.mjs`). Today: `/map/` 72.5 of 90 KB, `/` 43.6 of 45, `/stations/` 28.9 of 45, a system's page 22.6 of 45. The home page has about 1.4 KB to spare.
- **The Bay's generated files don't change:** `caltrain.json`, `network.json`, `network-timetables.json` and `places/stops.json` are byte-identical after every package here. The live service and the Bay's pages read them.
- **One live service instance.** 511 allows 60 requests an hour per key. SacRT's feeds are not 511's and need no key.
- **Two open packages edit the map island.** WP27 (the phone's sheet, #247) and WP25 (a card for any station, #232) both change `islands/BayMap.tsx`. The map packages here start after both are merged.
- **Workflows with `workflow_dispatch`** run only once they are on `main`; the owner runs them after merging.
- **Data honesty** (`CLAUDE.md`): every time names its source; illustrative values are labelled; no timetable data is invented.
- **Package rules** (`docs/roadmap.md`): a vertical slice, 1,000 to 2,500 changed lines, one branch and one PR to `main`.

## Approaches

Three ways to build Sacramento's screens were put to the owner.

1. **New screens from shared parts.** Sacramento gets its own home, station list and map island, built from the Bay map's parts (style, camera, line and stop drawing), and the Bay's screens change only where a number becomes a parameter. Least risk to the Bay; the cost is two map islands until the Bay's moves over. *The author's recommendation.*
2. **Generalise the Bay's screens.** One map and one set of pages, with the region as a setting. One of everything; the cost is that each Caltrain assumption inside working screens has to become a question the region answers, and the Bay carries the risk of each change. **Picked by the owner.**
3. **A static Sacramento first:** lists and departures, no map island. Smallest, and ruled out by the owner's ask for the map on day one.

What the pick costs, from an inventory of the code *(measured)*: the map island and its controller are 2,346 lines with about 240 mentions of Caltrain, its trains or its timetable. The camera, the style and the drawing layers already take a network as data. Three things don't, and are the real work: the map assumes a Caltrain corridor and station list always exist (an empty list crashes `nearest()`); trains placed from a timetable are drawn only for Caltrain; and the station pane has departures only for Caltrain. The guard on all of it is the Bay's own tests: 50 unit-test files with about 770 tests under `baymap/` and `stations/`, and 19 Playwright specs with about 340.

## The design

### A region as a setting

A region the site can show is one object, built at build time from the core's registry and the region's generated files, and handed to each shared screen as data. **(call)** What it carries:

| | Bay Area | Sacramento |
| --- | --- | --- |
| id, name | `bay`, "Bay Area" | `sac`, "Sacramento" |
| address prefix | none | `/sac` |
| box (map bounds) | the registry's | the registry's, checked against the data |
| systems, in order | the six | `sacrt` |
| main railway | `caltrain` | none |
| systems with a timetable on the map | `caltrain` | `sacrt` |
| files | today's addresses | `/sac/map/network.json`, `/sac/map/timetable.json`, `/sac/schedule/…`, `/sac/places/…` |
| basemap | today's archive | its own archive |
| live topics | today's | none, until the live package |
| has | Lines view, platform views, traffic, place search, station pages, photos | station pages, photos, place search and the Lines view, each after its package |
| listed in the switch | yes | no, until the owner flips it |

Rules:

- **The main railway is optional.** The Bay's is Caltrain: a corridor, numbered trains, the Area and platform views, station pages. A region without one has none of those, and the shared screens work without it. This is the largest single change to the map.
- **"The systems here" comes from the region,** never from the global `SYSTEMS` list. About 18 files read that list today. Until a screen's own package moves it, `SYSTEMS` keeps meaning the Bay's six, so no Bay screen gains a system on the way. Tables keyed by system (noun, short name, vehicle word, top speed, mark, colour) gain a row for `sacrt`; they stay global.
- **A region's object reaches an island as props.** No island imports every region's data, so Sacramento adds nothing to a Bay page's script beyond a few table rows.
- **Built for Sacramento, shaped for the others.** Only what Sacramento needs is built, but nothing may assume that a region has one system or that a system is in one region (the registry puts Metrolink in two). A region's home is `/<region>/`: with one system it is that system's page; with several and no main railway it is the first system's page in the registry's order, and the others are at `/<region>/systems/<id>/`, as the Bay's are at `/systems/<id>/`. Files are per region, so a system in two regions is built into each. A made-up region with two systems and no main railway, labelled as a fixture, is in the unit tests of the region object, the home and the list. **(call)**
- **Device storage that lists systems or lines is per region** (`caltrip.mapSystems`, `caltrip.mapLines`, `caltrip.mapPane`). The Bay keeps today's keys, so nobody's saved choices are lost. **(call)**

### Addresses and the region switch

- The Bay stays at the root. A new region lives under its id: `/sac/`, `/sac/stations/`, `/sac/stations/?station=<id>`, `/sac/map/`. **(owner)**
- Sacramento also has `/sac/stations/<id>/` for each station and `/sac/map/lines/`. **(owner)**
- Sacramento has no `/sac/plan`, `/sac/timetable`, `/sac/ride/…` or `/sac/alerts`. Its header shows three tabs: Now (its home), Stations, Map. **(call)**
- **One page file serves both addresses.** No page's markup or logic exists twice; how (an Astro rest parameter, or a thin page per region over a shared page component, as `BayMapPage.astro` is today) is the builder's.
- **The switch is the bar already on the home page** (`SystemBar.astro`). Today it names the region ("Bay Area", "Los Angeles and San Diego come next.") and links the six systems. The region's name becomes a control that lists the regions as plain links; regions not yet built are named as coming and aren't links. On a phone it is the sheet that bar already opens. **(call)**
- **Every page of a region names it:** in the title, and as a short label beside the Caltrip mark in the header that links to the region's home, where the switch is. **(call)**
- **The choice is remembered** on the device. A bare `/` sends a rider whose last region was Sacramento to `/sac/`, the way it already sends a rider to the system they chose last (`SystemStore.astro`). A link to the Bay from another region says so by name, so it isn't sent straight back. **(call)**
- **First visit to `/` is the Bay.** The site never asks for location on its own. "Near me" stays a tap; outside every region it names the regions Caltrip covers and says none is near. **(call)**
- **Until a region is listed** its pages exist at their addresses, carry `noindex`, and the switch doesn't offer it. The owner lists Sacramento by changing one value, in the package of their choosing; the author's suggestion is the one that lands the map, once the owner has run `tiles` for Sacramento. **(call)**
- **With one region listed, the Bay's pages look exactly as they do today:** no label in the header, and the bar's region name is plain text. The label and the switch appear on every region's pages, the Bay's included, when a second region is listed. So listing Sacramento is the one moment the Bay's pages change, and the package that builds the switch tests both states (a test build that lists Sacramento). The Bay's page titles never change; a prefixed region's titles carry its name. The remembered choice sends a rider on only to a listed region, and an unlisted region's pages store nothing. **(call)**

### Sacramento's home

`/sac/` is the screen the Bay already has for each system other than Caltrain (`pages/systems/[id].astro`), shown for SacRT, with the region bar above it. **(call)** It shows SacRT's two lines with their ends, the number of stations, links to Sacramento's Stations and map, and what Caltrip doesn't have for it (fares, trip planning). Where the Bay's version says "Caltrip has no departure times … yet", Sacramento's says where its departures are. Any count of trains running is labelled with its source, schedule or live.

### Sacramento's data

What the feed gives *(measured, feed `January_2027`, valid 2027-01-03 to 2027-04-03)*:

- Two light-rail routes: Gold (`507`) and Blue (`533`); 693 trips; 18,979 stop times, none untimed; three calendars (weekday, Saturday, Sunday) and one holiday swap; no `frequencies.txt`.
- `stops.txt` has no `location_type` and no `parent_station`, so the core's reader sees 104 separate stops.
- Names end in a direction: "… (NB)", "(SB)", "(EB)", "(WB)". With that ending removed the 104 stops are **55 names: 49 pairs** (the two platforms 10 to 149 m apart) **and 6 singles** downtown, where the two directions run on different streets.
- Headsigns are raw: "BLUE LINE TO CRC", "Gold Line To Sacramento Valley Station".
- No fare files. `zone_id` is 0 or 2 and means nothing without them.
- The 693 trips follow only 10 timed patterns; running times are the same all day.

How it is handled:

- **Stations by name.** A source may say that its stops group into stations by name: stops whose names are equal once a trailing direction in brackets is removed, and which lie within 250 m of each other, are one station, and each keeps its platforms. SacRT's feed must give 55 stations, 49 with two platforms and 6 with one; a test pins those numbers. A station is shown by the feed's name without the ending. **(call)**
- **Every station is on its line.** The reader takes a line's stops from one direction's longest trip, which would leave Sacramento's one-way downtown stations on no line (the Bay's known limit for 12 Muni stops). For Sacramento all 55 are on a line in the list and on the map, and both directions' track is drawn where they differ. Caltrain's output through the same reader stays byte-identical. **(call)**
- **Directions are named by where trips end.** A direction is "to <last station>"; a trip's destination is its own last station, so a short trip says "to Sunrise", not the line's end. The feed's headsign isn't shown. **(call)**
- **"Employee Platform Station"** is in the public feed and every Blue trip calls there. It is shown as published. **(call; see For the owner)**
- **No fare.** The station pane says Caltrip has no fares for SacRT and links to SacRT's own fare page. The link is checked by the builder, never a guessed amount.
- **The feed's dates are shown.** A page that shows Sacramento's times says which dates the schedule covers and what it shows outside them, as Caltrain's pages do with `FEED_END`. The feed starts on 2027-01-03.
- **A `region` command** beside the `system` command builds a region's files with `readSystem`, one system at a time: the network in the same shape as the Bay's `network.json` (so the shared parts read either) and the trips with times. The files are committed under `packages/data/generated/`. Each station's departures file is cut from them when the site is built, as Caltrain's `/schedule/<station>.json` is, and served under `/sac/`. Budgets: the map's timetable fetch at most 60 KB gzip, a station's file at most 15 KB gzip. *(Measured: SacRT's trips are 52 KB gzip written out plainly and about 2 KB as patterns and start times.)* **(call)**
- **A weekly refresh** by a workflow that needs no key, opening a pull request when the feed changed, as `gtfs-refresh` does for Caltrain. **(call)**
- **The Bay's builder is untouched.** `tools/map/build-network.mjs` and `readNetwork` keep producing the Bay's files from 511's bundle. The earlier spec left folding the readers to "the package that first draws a non-511 system on the map"; this design draws one without folding them, because the region's file has the same shape either way and the Bay's bytes are worth more than one reader. **(call)**
- **Provenance:** every generated file names the feed, its version, its dates and when it was fetched. The sources page names SacRT's GTFS.

### Stations in a region

`/sac/stations/` is the Bay's Stations screen given Sacramento. The list builder already works from a network and already works with no Caltrain stations.

- **The list:** SacRT's two lines, each with its stations in order, with the system's mark. With one system the system chips add nothing; they show from two systems up. **(call)** Counts written as words go past six.
- **The pane** opens on a station as it does in the Bay. For a system with a timetable it shows **scheduled departures by direction**: the next few each way, each with its destination and time, under a line that says they are SacRT's published schedule and gives the feed's dates. This is a new generic part; Caltrain's pane keeps its own (Plan buttons, live times, tracks). It is also the part a later package can give BART, Muni and VTA once their stop times are in the repo.
- **What the pane doesn't show for Sacramento:** a track, a delay, a fare, Plan buttons. It says plainly that Caltrip has no live times for SacRT (the words change with the live package, see Live data).
- **Place search and "Near me"** on Sacramento's Stations arrive with Sacramento's gazetteer. Until then the page shows neither.
- **Without script** every line and station is on the page as links, as in the Bay.

### A station's page

`/sac/stations/<id>/` is the Bay's station page (`pages/stations/[id].astro`) made a shared page. **(owner asked for the pages; the shape is a call)**

- **Parts any station with a timetable gets:** its name and lines (each with its name and colour); its photo, if it has one; scheduled departures by direction, the next few each way; the whole day's times by direction for weekdays, Saturdays and Sundays, which is also what a reader without script gets; its platforms, each with the feed's name and a link to find it; a link to the station on the region's map; the source line with the feed's dates; and the sentence that Caltrip has no fares for the system, with the link to the agency's fare page.
- **Parts only the main railway's stations get,** unchanged: the fare zone, the live board with tracks, notices, facilities, connections and the platforms view. A Caltrain station's page is the same to the byte as far as the build allows, and the same to the eye.
- **No section without data.** The existing rule holds: Sacramento's pages have no facilities or connections sections, because no feed gives them.
- **Rows in Sacramento's list link to these pages** and open the pane on a plain click, as Caltrain's rows do. The pane links to the page.

### Station photos

Sacramento's stations get photos by the house rule (`docs/facts.md` › Station photos, `tools/photos/README.md`): the lead picture of the station's Wikipedia article if it shows the station, otherwise the newest sharp picture in its Commons category; a licence the tool takes; no picture whose subject is a recognisable person; alt text written from the picture. **(owner asked for photos; what follows is a call)**

- **Each picture is looked at before it is listed.** The thread opens every candidate, judges it against the rule and writes the alt text from what it shows. Nothing is listed unseen, and nothing is chosen by a script. The owner reviews the whole set on the PR's preview before merging.
- **A station with no picture that serves has none.** Its pane and page start with its name, as they do today for a station without one. The PR says how many of the 55 have a picture.
- **The photo tool takes a region's station ids,** and a region's photo list reaches only that region's pages, so the Bay's scripts don't grow.
- **The contact question stands.** Wikimedia asks automated clients for a contact; the tool runs by hand without one until the owner says which to use (`docs/roadmap.md` › Waiting on the owner).

### The Lines view

`/sac/map/lines/` is the Bay's Lines view given Sacramento. **(owner asked for it; what follows is a call)**

- **A layout per region.** The Bay's is one hand-kept grid (`packages/data/diagram/layout.json`, 170 × 180, checked by `checkLayout`). Sacramento gets its own, drawn by the thread under the same rules (runs at 0, 45 or 90°; one mark per cell; stops in the network's order): the Blue line roughly north to south, the Gold line west to east, the track they share downtown as a bundle, the one-way downtown stations each on its own run, and the Sacramento and American rivers as water if they help a rider place the lines. The owner looks at it on the PR's preview.
- **The view takes a region:** its diagram file (`/sac/map/diagram.json`), its systems and lines, and no Caltrain spine or Caltrain-only label rules where there is no main railway.
- **Trains on the strip** come from the same source as the map's: the schedule, or live once it is there.
- **The weekly refresh checks the layout,** as the Bay's does: a station added or moved in SacRT's feed fails the check and the refresh PR opens as a draft.

### The map in a region

`/sac/map/` is the Bay's map given Sacramento.

- **Geography from the region:** bounds, the ring the camera may not leave, the phone's bearing, the label latitude, the whole-region shortcut's name ("Sacramento"), and the address prefix the map's own links and history use. These are single values today.
- **No main railway.** With none, the map has no corridor, no Area or platform views, no station snap to Caltrain's list, and none of the words that name Caltrain. Nothing reads the first Caltrain station to find a default.
- **Systems, keys and colours from the region.** Sacramento's key shows one system with its two lines in the feed's colours (Gold `EED211`, Blue `0000FF`), each with its name, since colour never carries meaning alone. SacRT's tile colour is a new token, chosen by the builder to pass contrast in both themes. **(call)**
- **Trains from the schedule.** The drawing layers already accept a vehicle whose source is the timetable. A new function turns a region's trips into those vehicles for the current minute, and they reach the layers, the picked-train card, the glance and the "trains now" list when no live view has them. A train placed this way says it is where the timetable puts it. **(call)** The same path can later draw the Bay's ferries and regional rail from `network-timetables.json` when the live service is down; that isn't part of this work.
- **A tap on a station** opens what the Bay's map opens for a station that isn't Caltrain's: WP25's card, which these packages follow. Its departures come from the same generic part as the pane's.
- **Basemap:** one archive per region, cut from the same Protomaps build to the region's box at the same zooms, stored beside the Bay's on R2 and addressed from the existing `PMTILES_URL` by name, so no new variable or secret. A small committed dev archive per region serves previews and tests, under the same 2 MB limit. The `tiles` workflow takes a region. Sacramento's box is about a twelfth of the Bay's area. **(call)**
- **No traffic switch** in Sacramento. The control that leads to the Lines view shows once the region has a layout.
- **`/sac/map/` is a map page** for the script limit (90 KB), for the page layout (no site header or footer) and for the service worker, all of which match on `/map` today.

### Live data

What is known *(measured, 2027-01-02, six fetches from 01:09 to 04:21 PST, when no light rail runs)*: SacRT's three GTFS-Realtime feeds (`vehicles`, `trips`, `alerts` under `bustime.sacrt.com/gtfsrt/`) answer without a key. The vehicles feed held up to 91 vehicles, none on a trip; the trips and alerts feeds were empty. The host is SacRT's bus tracker and every label was a four-digit bus number. **Whether light rail is in the feeds is not known.**

- **The first step of the live package is a recording** of the three feeds, kept as a fixture: one hour between 07:00 and 09:00 on each of two weekdays. An hour in which the feeds are empty for buses too is an outage and is recorded again. It decides the rest. **(owner; the hours and the second day are a call)**
- **What counts.** Light rail is in the feeds when trip updates or vehicle positions carry trips of route `507` or `533`. Trip updates give live times; positions with a trip give live positions; each is built only if it is there. A vehicle with no trip can't be told from a bus or put on a line, so it counts as not there. **(call)**
- **The owner rules on the recording.** The builder posts what the two hours held on the issue and builds nothing past the recording until the owner has said which branch applies. **(call)**
- **If light rail is there:** the one live service gains a source per agency (BART's keyless feed is the precedent), polls SacRT at a rate its terms allow, and serves a network view per region; no topic carries a region today. Sacramento's pages subscribe to their region's topics. Trains on the map become live positions where the feed gives them, and departures gain live times beside the scheduled ones, each saying which it is. **(call)**
- **If it isn't:** none of that is built. Sacramento's pages say that SacRT's public live feed carries no light rail, give the date it was last checked, and say the times are its published schedule. The sentence states what was seen and when, not more. The recording and a short note on how to switch live on stay in the repo. **(owner; the wording rule is a call)**
- **Until the recording exists,** Sacramento's pages say Caltrip has no live data for SacRT yet, and don't say "No live data right now", which means an outage.
- **Alerts** are judged from the same recording: if SacRT's alerts feed carries light-rail notices they are part of the live package; if not, nothing is shown.

### Offline and the checks

- **Service worker:** the rules that keep `/stations/`, `/schedule/*`, `/places/*` and `/map/network.json` also keep a region's under its prefix.
- **`script-size`** treats a region's map as a map page, and reports every `/sac/` route.
- **`qa:browser`** gains `/sac/`, `/sac/stations/`, `/sac/stations/?station=<one>` and `/sac/map/`.
- **The Bay's tests are the guard.** A package that reworks a shared screen changes a Bay test only to hand it the region, never to change what it expects, and its PR shows each Bay route before and after at both sizes in both themes.

## Acceptance

1. Every Bay address, page and generated file is unchanged: the generated files byte-identical, the Bay's unit and browser tests passing with their expectations untouched, before-and-after pictures of each Bay route matching.
2. `pnpm --filter @caltrip/data region -- --region sac` needs no key and writes Sacramento's files: 2 lines, 55 stations (49 with two platforms, 6 with one), all 55 on a line, 693 trips, fares `none`, provenance on each file.
3. `/sac/`, `/sac/stations/` and `/sac/map/` render through the same page and island code as the Bay's; the repo has no second map island, list or pane.
4. Every Sacramento time shown says it is SacRT's published schedule and gives the feed's dates. No fare, delay, track or live time is shown that a feed didn't give.
5. Script, first load, gzip: `/` and every other Bay page within today's limits with no Sacramento data in them; `/sac/map/` under 90 KB; every other `/sac/` page under 45 KB.
6. A search of the shared screens finds no test of a region's id, and no `system === "caltrain"` test that wasn't there before.
7. The region switch lists only regions marked as listed; an unlisted region's pages carry `noindex`.
8. Each of Sacramento's 55 stations has a page with its scheduled departures and its whole day's times. Every listed photo passes the tool's licence and credit check and has alt text. `checkLayout` passes on Sacramento's layout with all 55 stations on it.
9. `pnpm verify` green for every package; `qa:browser` green on the `/sac/` routes at both sizes in both themes.
10. The live package starts with a recording committed as a fixture, and builds past it only on the owner's ruling, which its PR quotes.

## The packages

Numbers are provisional. Each is one thread, one branch from `main`, one PR.

| | package | starts after | what a rider or the owner gets |
| --- | --- | --- | --- |
| WP39 | **Sacramento's data.** Stations by name, both directions on a line, direction names, the `region` command, the committed files, the weekly refresh, the registry's built systems per region | now | Sacramento's files in the repo; nothing visible |
| WP40 | **Regions in the site.** The region object, the prefix, the header's label and tabs, the switch in the home bar, the remembered choice, `sacrt`'s table rows and kit token, Sacramento's home, the layout, service worker, `script-size` and `qa:browser` rules | WP39 | `/sac/`, unlisted |
| WP41 | **Sacramento's stations.** The Stations list by region, the pane's generic scheduled departures, per-station files served under `/sac/schedule/`, the sources page | WP40 | `/sac/stations/` with departures |
| WP42 | **A page for each Sacramento station.** The station page as a shared page: generic parts for any station with a timetable, Caltrain's parts for Caltrain's | WP41 | `/sac/stations/<id>/` |
| WP43 | **Sacramento's station photos.** The photo tool by region, each picture looked at and described, the set reviewed by the owner | WP42 | photos in Sacramento's pane and pages |
| WP44 | **Sacramento's basemap and place search.** `build-tiles` and `build-places` by region, the `tiles` workflow's region input, the committed dev archive, "Near me" and place search on Sacramento's Stations | WP41 | search on `/sac/stations/`; tiles ready for the map. The owner runs `tiles` for Sacramento after merging |
| WP45 | **The map takes a region.** Geography, prefix and storage from the region; the map without a main railway; Sacramento's lines, stations and key; a station's card with scheduled departures | WP44, and WP25 and WP27 merged | `/sac/map/` with lines and stations |
| WP46 | **Trains from the schedule on a region's map.** Trips to vehicles, the picked train, the glance and the list | WP45 | SacRT's trains on the map, labelled as timetable positions |
| WP47 | **Sacramento's Lines view.** A layout per region, Sacramento's drawn and checked, the view taking a region | WP46 | `/sac/map/lines/` |
| WP48 | **Sacramento live.** The recording first; then, on the owner's ruling, the source, the region's view and the pages' live times, or the "no live light rail" words and a parked note | the recording: now. The rest: WP46 | live trains and times, or an honest statement that there are none |

The screen packages run mostly in a line: WP39, WP40, WP41, then WP42 and WP44 side by side (one owns the station page, the other the tools and the Stations search), WP43 after WP42, then WP45, WP46, WP47. The map comes late because it needs WP41's departures part for its station card and WP44's dev archive for its checks. WP25's card reads only the live service's `stop/<id>` view, which Sacramento won't have, so WP45 gives that card the pane's scheduled departures. WP48's recording can run beside everything. Its live half and WP47 both change how trains reach the screens; whichever merges second rebases. If the live half passes 2,500 lines it is cut in two, the service first and the screens second.

## Left to the builder

- The region object's name, shape and where it lives, and how one page file serves two addresses.
- How the reader puts both directions' stops and track on a line without changing Caltrain's bytes.
- The form of the region's timetable and station files, inside the budgets.
- The names of new storage keys, the remembered-region key and the query that names the Bay.
- SacRT's tile colour and glyph (a tram, as VTA's and Muni's), inside the contrast rule.
- The exact words on each page, inside Data honesty and the sentences quoted above.
- How the `tiles` workflow names a region's archive.
- How the station page keeps Caltrain's parts beside the generic ones, and where a region's photo list is kept.
- Sacramento's layout: its grid size, bends and name sides, inside `checkLayout`'s rules.
- SacRT's polling rate, from its terms and the recording.
- Sacramento's box, if the data shows the registry's starting value is tight.

## For the owner

Calls worth a second look before approving:

1. **SacRT's licence: accepted by the owner, 2027-01-02** ("I accept SacRT's terms"). WP39 may commit SacRT's data and the site may serve it, inside the terms in item 4.
2. **The map packages wait for WP25 and WP27.** If either is stalled, say which gives way.
3. **When Sacramento is listed.** Suggested: with WP45, when stations and the map are both there and you have run `tiles` for Sacramento; trains, the Lines view and live follow. Listing it is also when the Bay's pages gain the region label in the header and the switch in the home bar.
4. **SacRT's licence** (read on its data portal, 2027-01-02) lets its data be used, reproduced and redistributed, forbids using SacRT's trademarks with the data, and can be withdrawn without notice. Caltrip would name SacRT in plain text as the system and the source, as it names every system, and use no logo. Whether plain naming sits within that licence is the owner's to judge.
5. **"Employee Platform Station"** shown as the feed publishes it. The other choice is to leave it out of the list and the map.
6. **Sacramento's home is the system page,** not a Now with next departures from a chosen station. A Now for Sacramento would be its own package after these.
7. **You rule on the live recording.** Two weekday hours are recorded; you say whether light rail is in the feeds before anything more is built.
8. **Ten packages.** The pick made the work larger than building beside the Bay: four of the ten (WP40, WP42, WP45, WP46) are mostly rework of Bay screens, and the map arrives late.

Written in after your approval, for the three things you added:

9. **Station pages** are the Bay's station page made shared, not a new page. Caltrain's pages must come out looking the same.
10. **Photos** follow the house rule, each one looked at by the thread and the set reviewed by you on the preview. Stations with nothing suitable on Commons have no photo; expect gaps.
11. **The Lines layout for Sacramento is drawn by the thread,** not on a design canvas, and you look at it on the preview.
12. **BART, Muni and VTA still get no pages or boards.** Sacramento's stations do only because SacRT's stop times are in the repo.

## Paths

- `packages/data/src/core/**`, `packages/data/scripts/`, `packages/data/generated/` (a region's files), `.github/workflows/` (a region refresh; `tiles.yml`)
- `apps/web/src/lib/` (the region object, `system.ts`, `places.ts`, `stationsList.ts`, `stationPane.ts`, `sources.ts`), `components/{SiteHeader,SystemBar,SystemStore}.astro`, `layouts/Base.astro`, `pages/**`, `stations/**`, `baymap/**`, `islands/{BayMap,StationSearchIsland,SystemSheetIsland,SystemLiveIsland}.tsx`, `pages/sw.js.ts`
- `apps/web/scripts/{script-size,qa-browser}.mjs`, `apps/web/e2e/`
- `packages/ui/src/tokens/tokens.json` and the kit's system key (one row for `sacrt`)
- `packages/data/diagram/` (a layout per region), `apps/web/src/baymap/lines/**`
- `tools/photos/**`, `apps/web/public/stations/photos/`, `docs/facts.md` › Station photos
- `tools/map/{build-tiles,build-places}.mjs`, `tools/map/lib/paths.mjs`
- `services/live/**` (WP48 only)
- `docs/data.md`, `docs/data/network.md`, `docs/live-service.md`, `docs/map.md`, `docs/map/`, `docs/screens/`, `docs/facts.md`, `docs/roadmap.md`, `docs/roadmap/`

## What follows, not designed here

- Los Angeles (Metrolink) and San Diego (the Trolley, Coaster, Sprinter): data and a registry entry each, once their live keys are requested.
- The planner, and with it Caltrain's own screens on the generic model and a Now for every region.
- Departure boards for BART, Muni and VTA, through the pane's generic part, once their stop times are in the repo.
- The Bay's ferries and regional rail drawn from their timetables when the live service is down.
