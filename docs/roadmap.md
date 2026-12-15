# Roadmap — from `main` @ `52b0313` to the first release

Written 2026-11-10. This replaces the spawn order in `docs/threads.md` › Pass 3. The acceptance criteria there still hold; what changes is how the work is cut. Twelve remaining tasks and eight loose follow-up issues become **six work packages**, each one thread, one branch and one PR.

Each package has a brief in `docs/roadmap/` and an issue created from it (#67 to #72; the first issue in each row's "closes" column below). The old task issues #36–#40, #42, #44 and #46–#50 are closed as superseded. To hand a package off, start a boxes.dev thread with: `Do issue #<n>. Read CLAUDE.md first, then the issue; it is your whole brief.`

## Why the cut changed

What the PRs so far brought (lines added / removed, files):

| work | PRs | size | note |
| --- | --- | --- | --- |
| kit (one thread) | #1 #3 #5 #8 #12 #14 | 2,976 / 28 in six slices | stacked; the slices merged into each other's branches, not `main` |
| screens (one thread) | #2 #4 #6 #7 #9 #10 #11 | 2,406 / 53 in seven slices | stacked the same way; #10 and #11 were 92 and 71 lines |
| untangling the stacks | #16 | 4,295 / 8, 170 files | a PR that existed only to land the two stacks |
| live | #13 | 4,741 / 2 | one PR |
| map | #15 | 5,290 / 2 | one PR |
| data | #17 | 2,892 / 22 | one PR |
| Pass 3 so far | #56 #60 #61 #63 #66 | 303, 73, 278, 280/422, 1,373/452 | five threads; three under 310 lines |

Three things cost more than they needed to:

1. **Threads were cut by layer, not by feature.** Screens and map could not wait for the kit or the data package, so they built 35 stubs and their own fixtures. All of Phase 2 (six tasks) exists to remove them.
2. **Small tasks pay the full fixed cost.** Every thread reads the rules and four or five specs, installs, builds, runs the Playwright and axe matrix (two widths, two themes) and writes a handoff. #60 did that for 73 lines.
3. **Leftovers became issues.** Five Pass 3 PRs opened eight follow-up issues (#54 #55 #57 #58 #59 #62 #64 #65), most of them an hour's work inside paths the thread already owned.

## Sizing rules from here on

- **A package is a vertical slice.** It owns every layer it needs: screen, kit props, data query. A kit prop addition ships in the same PR, in its own commit, not a separate PR.
- **Aim for 1,000–2,500 changed lines** and one verification pass at the end. Commit per milestone so the PR reads in steps.
- **Finish your own leftovers.** Anything inside the paths you own that takes under about an hour is done in the PR. Open an issue only for work in another package's paths or work that needs the owner.
- **Never stack.** One branch from `main`, one PR to `main`.
- **Design System publishes happen once**, in WP6, not after each kit change.

The trade: a larger PR takes longer to review and a thread that goes wrong wastes more. The milestone commits and the acceptance checklist in each issue are there to keep review tractable.

## Step 0 — owner

Merge the five open PRs, in this order: #63, #66 (it will need a one-line rebase on `docs/data.md`), #61, #60, #56. Then answer the decisions below; D2 and D3 change what WP1 builds.

## Packages

| id | package | absorbs | closes | depends on | agent | est. size |
| --- | --- | --- | --- | --- | --- | --- |
| WP1 | [Screens, whole](roadmap/wp1-screens.md) | 2.2, 2.3, 2.4, kit prop gaps, part of 4.1 | #67 #62 #22 #23 #27 #29 | step 0; D2, D3 | Claude (canvas) | ~2,500 |
| WP2 | [Map, whole](roadmap/wp2-map.md) | 2.5, 3.4 | #68 #24 #25 #26 #57 | step 0; D4 for the upload | Claude (canvas) | ~2,000 |
| WP3 | [Ops and docs sweep](roadmap/wp3-ops.md) | loose issues, spec fold-back | #69 #54 #55 #58 #64 | step 0 | any, cheapest | ~400 |
| WP4 | [Live in the app, on Fly.io, and offline](roadmap/wp4-live.md) | 3.2, 4.4, Fly.io deploy, per-feed poll intervals | #70 #65 | WP1, WP2; a Fly.io account and `FLY_API_TOKEN` for the first deploy | any | ~2,200 |
| WP7 | [Motion grammar](roadmap/wp7-motion.md) | motion verbs, runtime, five moments | issue: to be opened by the owner | WP4 | any | ~1,500 |
| WP5 | [Budgets, performance, facts](roadmap/wp5-budgets.md) | rest of 4.1, 4.2, 4.5 | #71 | WP4; D4 | any | ~1,000 |
| WP6 | [Release check](roadmap/wp6-release.md) | 2.6, 4.3, Design System publish | #72 #59 #34 | WP5; D4 | Claude (Artifact tool) | docs + screenshots |

Sizes are estimates from the PRs above, not measurements.

## Order

```
step 0 ──┬── WP1 screens ──┐
         ├── WP2 map ──────┼── WP4 live + offline ── WP7 motion ── WP5 budgets ── WP6 release check
         └── WP3 ops ──────┘
```

WP1, WP2 and WP3 run at the same time; their paths don't overlap (each issue lists them). After that the work is serial, because WP4 and WP5 both own all of `apps/web`.

## Decisions

| id | decision | blocks | recommendation |
| --- | --- | --- | --- |
| D1 | Where `services/live` is hosted, and whether to ask 511 for more quota | production live data (WP4 ships against the replay either way) | **decided 2026-11-11:** Fly.io, one Machine in `sjc`; the 511 quota request is still to send |
| D2 | Script budget: every island page is 73.5–76 KB gzip against 70, and `react-dom` alone is 64 | WP5 | **decided 2026-11-10:** fine for now; stay on React, no page grows by more than 2 KB, WP5 revisits. 2026-11-13: WP7 Motion may grow a page by up to 3 KB so that all four motion rules and haptics ship; WP5 measures after it. **Relaxed for #169 on 2026-12-07** (owner: "Ignore the script budget for now, raise it and we shall circle back to it later"): Now's first script grew from 32,838 to 35,751 bytes gzip (+2.9 KB) for the two pickers' closed fields (WP28, #250); the 70 KB ceiling stands. **Back within the rule on 2026-12-09** (#250): Now's pickers are a chunk fetched when they are drawn, and Now's first script is 34,175 bytes (+1,337 over 32,838; `main` had grown to 36,098 since). |
| D3 | #62: how Plan, Now and Timetable cover every station pair and the weekend | WP1 | **decided 2026-11-11:** one static JSON file per origin station (31 files), fetched on demand and filtered by destination; weekend rows at build time |
| D4 | Cloudflare: account, two repo secrets, an R2 bucket, a Web Analytics token | previews, production tiles, Lighthouse CI, WP6 | do it before WP2 finishes |
| D5 | Adopt the sizing rules above (kit changes inside feature PRs, six packages instead of twenty tasks) | everything | **decided 2026-11-10:** adopted |

## Owner feedback, 2026-11-13: four more packages

From the owner's review of the running site. Each is one thread, one branch, one PR, under the sizing rules above.

| id | package | closes | paths it shares with another package | est. size |
| --- | --- | --- | --- | --- |
| WP8 | [Place search](roadmap/wp8-search.md): any place typed maps to its nearest stations | #88 | none | ~1,500 |
| WP9 | [Line at a glance and map chrome](roadmap/wp9-line.md): the glance redrawn with a key; the map's zoom switch at the bottom | #89 #83 | `PlanIsland.tsx` heading row (WP10); `LineStrip` alerts wiring (WP11) | ~1,500 |
| WP10 | [Plan detail](roadmap/wp10-plan.md): each train opens to its own stops, live status and alerts | #90 | `PlanIsland.tsx` (WP9 touches one row) | ~1,200 |
| WP11 | [Alerts, connected](roadmap/wp11-alerts.md): a line-wide alerts topic, the header count, notices on Station, Ride and Map | #91 | see WP9 | ~1,500 |
| WP12 | [Kit and docs leftovers](roadmap/wp12-kit-leftovers.md): the stale flag through SavedTrip, sourced kit samples, `docs/data.md` | #99 #85 #86 #96 | `SavedTripIsland.tsx` (#95) | ~300 |
| WP13 | [Place search, second pass](roadmap/wp13-search-2.md): PR #102's review fixes, offline places, BART and VTA stations | #106 #100 #101 | `PlanIsland.tsx` query effect (WP10) | ~1,500 |
| WP14 | [One fact once, and the brand in the app](roadmap/wp14-once.md): Now's repeats, filler cards, the footer, the logo in the header, icons and social image | #108 | starts after WP9; leaves Plan to WP10 and search to WP13 | ~1,200 |

The four can run at the same time: each issue lists its paths and names the one or two lines it shares. WP8 (#102) and WP12 (#104) are merged, as are WP5 (#97) and the layout-shift fix (#105). WP9, WP10, WP11 and WP13 can start now and run at the same time; each brief opens with where `main` is and names the lines it shares. WP11 also carries #94 and #103. Sizes are estimates.

Owner step for WP11: set the repository variable `PUBLIC_LIVE_URL` to `https://caltrip-live.fly.dev` and re-run `deploy` on `main`. Until then production has no live layer and `/alerts/` says so.

## Map rework, 2026-11-24: six packages

The owner asked for the map to be rethought: a free map (pan, zoom, turn; no tilt) of San Francisco and the South Bay, with BART, VTA light rail, Muni Metro and ferries drawn as lines beside Caltrain, trains that say how fresh their place is and move between reports, a Station view that shows a train only when one is there, and a traffic layer for slow roads. The design is [`docs/superpowers/specs/2026-11-24-map-rework-design.md`](superpowers/specs/2026-11-24-map-rework-design.md), approved 2026-11-24, with mockups in [`docs/design/map-rework/shots/`](design/map-rework/shots/). Each package has a plan in `docs/superpowers/plans/` and a brief here; the brief is the issue.

| id | package | plan | closes on the way | starts after | est. size |
| --- | --- | --- | --- | --- | --- |
| WP15 | [M1 Network data and Bay tiles](roadmap/wp15-network-data.md): every system's lines, stops and connections from 511's regional GTFS, weekly; tiles for the Bay | [m1](superpowers/plans/2026-11-24-map-m1-network-data.md) | #128 #137 #164 | now | ~1,500 |
| WP16 | [M2 Live for every system](roadmap/wp16-live-systems.md): the regional and BART feeds, a `network` view and a `connections` view, the budget and placing fixes | [m2](superpowers/plans/2026-11-24-map-m2-live-systems.md) | #153 #154 #155 #156 #159 #161 | WP15 | ~2,500 |
| WP17 | [M3 The new map](roadmap/wp17-new-map.md): free camera, shortcuts and snap, systems and switches, connection marks, the sheet and its keys, picking a train | [m3](superpowers/plans/2026-11-24-map-m3-new-map.md) | #162 #165 where they touch | WP15 | ~3,500 |
| WP18 | [M4 Trains that move](roadmap/wp18-trains-that-move.md): ring, halo and tail; moving between reports; other systems' trains; live connections in the Area sheet | [m4](superpowers/plans/2026-11-24-map-m4-trains-that-move.md) | | WP16, WP17 | ~1,500 |
| WP19 | [M5 Station states](roadmap/wp19-station-states.md): PlatformPlan redrawn; now arriving, at the platform, now departing | [m5](superpowers/plans/2026-11-24-map-m5-station-states.md) | | WP16, WP17 | ~1,000 |
| WP20 | [M6 Traffic](roadmap/wp20-traffic.md): TomTom flow tiles reduced by the live service; the layer, its switch and key | [m6](superpowers/plans/2026-11-24-map-m6-traffic.md) | | WP17, and the owner's two confirmations | ~1,200 |

```
WP15 ──┬── WP16 ──┬── WP18
       │          ├── WP19
       └── WP17 ──┼──────────
                  └── WP20
```

WP16 and WP17 run side by side (one owns the service, the other the map's web code). WP18, WP19 and WP20 run side by side once their parents are in: they own different files and share a few lines of `apps/web/src/islands/BayMap.tsx`. The release check (WP6, #72) follows the last of them and publishes the Design System once.

Owner steps:

- **Before WP16's recording:** say on its issue whether the Actions secret `TRANSIT_511_API_KEY` is also one of the service's keys (the recording spends 33 requests in ten minutes on it).
- **Before WP20 starts:** a TomTom key, and the two confirmations its brief lists (the real free allowance; that the terms allow traffic over a non-TomTom map and a reduced server copy). Then `fly secrets set TOMTOM_API_KEY=… --app caltrip-live`.
- **Any time before WP17 reaches its sheet:** send [`docs/design/map-pane-brief.md`](design/map-pane-brief.md) to Claude Design and put the answer on WP17's issue. Without it the mockup's pane is built and the answer becomes a follow-up.
- **After WP16 merges:** if its PR says the Fly machine needs 512 MB, that is a small monthly cost you accept by merging.

## Map rework, second pass, 2026-11-27: four packages

The six map packages are merged. The owner's notes from using the result are in [`docs/superpowers/specs/2026-11-27-map-second-pass-notes.md`](superpowers/specs/2026-11-27-map-second-pass-notes.md), each set against what `main` does, with what was decided. Each package's brief is its issue; the notes are the design.

| id | package | notes | closes on the way | starts after |
| --- | --- | --- | --- | --- |
| WP21 | [A: the Bay ring, ferries, trains on their own lines](roadmap/wp21-map-tidy.md): `/map/` back in budget first; Line retired and Bay as the ring of the Bay; ferries live; dots on their lines with one system on | 2, 4, 7 | #200 #186 #199 | now |
| WP22 | [B: stops that read at every zoom](roadmap/wp22-stops-by-rank.md): a rank for every station from the data; marks and names by rank | 1 | | now |
| WP23 | [C: the pane](roadmap/wp23-map-pane.md): the designed pane, a pane that folds away, system cards with their legends, a picked train as a glyph of its kind | 5, 6, 8 | #190 | WP21, and the design answer exported |
| WP24 | [D: a card for any train, and how it has run lately](roadmap/wp24-train-card.md): a hover card; Caltrain timeliness over 7 and 30 days, kept in R2 | 3 | | WP21, and the R2 bucket and token |

WP21 and WP22 run side by side (one owns the camera and the train layers, the other the stop layers). WP23 and WP24 run side by side after WP21; both touch `apps/web/src/baymap/sheets.tsx`, so the second to finish rebases.

Owner steps:

- **For WP23:** send [`docs/design/map-pane-brief.md`](design/map-pane-brief.md) (now the one brief for the pane, old asks and new) to Claude Design on the Map pane canvas, then export the canvas into `docs/design/map-pane/` as `docs/design/README.md` describes. WP23 doesn't start without it.
- **For WP24:** create a private R2 bucket (`caltrip-history`) and an API token scoped to it (object read and write), and set the four Fly secrets the brief names on `caltrip-live`.
- **After WP21 merges:** ferries appear on production by day, with their switch off at first.

### Next, not yet cut (owner, 2026-11-27)

Three more asks, recorded so they aren't lost. None belongs inside WP21 to WP24: they are on other screens. Each becomes a package once its open question is answered.

| Ask | Shape (a proposal) | Couples with | Open |
| --- | --- | --- | --- |
| **Alerts: filter when there are many.** "Filter per service if there are multiple alerts (more than 5, perhaps)." | When the page holds more than 5 alerts, a row of filter chips appears above the groups; 5 or fewer, no chips. The groups (On your trips, Across the line, Planned) stay. | The open alerts issues, as one "Alerts, second pass" package: #131 (blank without script), #157 and #158 (hours-old copies labelled as 511's) | Settled (owner, 2026-11-27): by subject, meaning what an alert is about (trains, a station, an elevator, planned work). |
| **Stations: every system, filtered by system.** "Filter by System but show all the stations with the appropriate System tag (logo if permitted), since the default view will be all stations." | The Stations page lists every drawn system's stations, each with a tag for its system, and chips to filter by system; all shown at first. The data is already in `network.json`. | After WP22 (every station gets a rank, which can order the list) and WP23 (the four vehicle glyphs and the system colours, which are the tag) | **Logos are not permitted**: the repo's rule is no agency logo or wordmark, and they are trademarks. The tag is the system's colour, its vehicle glyph and its name. Also open: what a BART or Muni station's row links to, since only Caltrain stations have pages (a proposal: the map, centred on it). |
| **Timetable: reversing direction moves.** "Motion grammar for reversing the directions." | When the swap button is pressed, the two station names Carry past each other to their new places and the timetable's rows Depart and Arrive in the new direction; figures swap at once and never fade; a reduced-motion twin. The same bar is on Plan, so it gets it too. | #169 (the StationPicker on Now), as one small "station bar" package: both are the From / To bar | Designed: [`docs/design/station-picker/`](design/station-picker/README.md) boards 15 to 21, spec on board 17. Its three questions for the owner: Now's hero reverse button, the arrows' half turn, #169's budget call. The budget call was answered on 2026-12-07 and #169 is cut as WP28 (below); the motion still waits on the other two. |

## Map: any station can be picked, 2026-12-01: one package

The owner's ask on 2026-12-01: stations of the other systems (BART, VTA, Muni, ferries, regional rail) get a card on the map, by zoom depth, and a double tap goes to the closest station. It was settled in a design session and drawn on the canvas exported to [`docs/design/station-card/`](design/station-card/README.md); board 5 is the spec and says what the owner decided and what the design proposes.

| id | package | design | starts after |
| --- | --- | --- | --- |
| WP25 | [A card for any station, by tap, snap or double tap](roadmap/wp25-station-cards.md): a view of any station's next departures in the live service; the pick, its mark and its card; snap and double tap; a stations list in each system's card for the keyboard | `docs/design/station-card/` | WP22 (the ranks that say what is drawn); WP23 for the keyboard's list only |

Owner steps:

- **Before WP25 starts:** done. The issue is #232. The six lines the spec board marks "proposed" were confirmed on 2026-12-06, and on 2026-12-07 the phone's two changed: under 900px the card is in the bottom sheet, with a Back to the view before the pick (the section below; the brief is edited to match).
- It needs no new secret and no new 511 requests: the feeds it reads are already polled.

## The owner's rulings, 2026-12-06 and 12-07: three packages, and WP25's phone

The owner ruled on five open issues: #236 (other systems' trains as buttons), #232 (the station card on a phone, and the phone's sheet), #167 and #169 (Now), and #72 (the release check). The rulings, each set against what `main` does and with what follows, are in [`docs/superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md`](superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md). No canvas was drawn for any of it: each package builds plainly from the kit and shows the result in its handoff.

| id | package | notes | issue | starts after |
| --- | --- | --- | --- | --- |
| WP25 | [A card for any station](roadmap/wp25-station-cards.md), **changed**: under 900px the card is in the sheet, with Back; the stations list and the stop lists are #244's | 2 | #232 | WP24's page half, to share the card's shell |
| WP26 | [A system's trains and stations by line, in its card](roadmap/wp26-system-lists.md): line chips, one line at a time, every train a button, a stop's other lines switching the group | 1 | #236 | now |
| WP27 | [The phone's sheet, easier to use](roadmap/wp27-phone-sheet.md): Systems closes what it opened; the handle drags; the step goes both ways; a tap on the map lowers it | 3 | #247 | now |
| WP28 | [Now: the StationPicker in both places, and each train once](roadmap/wp28-now-picker.md) | 4 | #169 #167 | now |

WP26, WP27 and WP28 can start now and run side by side. WP28 owns Now and touches nothing of the map's. WP25, WP26 and WP27 each touch a few lines of `apps/web/src/islands/BayMap.tsx`; WP25 and WP26 meet at `pane/SystemStations.tsx`, where the seam is its `onStop` prop (WP25 changes what it does, WP26 where the list is drawn); WP25 and WP27 meet at the sheet's height. Whoever merges second rebases. #239 and #241 keep their own items in the kit's Sheet.

To hand one off: `Do issue #<n>. Read CLAUDE.md first, then the issue and the brief it names; together they are your whole brief.` For #236, #232 and #169 the issue's body predates the rulings: the comment of 2026-12-07 on each records the owner's rulings, says what changed and names the brief, and where they disagree the brief wins.

**The release check (WP6, #72) waits**, by the owner's ruling: "let there be substantial work to be designed first." It follows these packages and whatever is designed next.

**D2 is relaxed for #169** (owner, 2026-12-07: "Ignore the script budget for now, raise it and we shall circle back to it later"): Now may grow by the two pickers' closed fields. WP28 reports the figure and opens the issue to come back to it.

**The design pass for these** is one brief, [`docs/design/map-lists-and-sheet-brief.md`](design/map-lists-and-sheet-brief.md), for Claude Design on the Map pane canvas as its fourth pass: the line chips (and the Alerts filter chip, #235), a system's card with its lists, the station card in the phone's sheet, the sheet's drag, and eight small rulings left open by the map pane's handoff. WP26, WP27, WP25's phone milestone and #235 start after its answer is exported.

Not cut, and why: Caltrain's own lists moving into its card (the owner's "eventually", note 1); reversing direction with motion (two questions open, above); #235, #238 to #243 and the bugs keep their own issues.

## The fourth pass, drawn, 2026-12-08: the order to build it

The design pass is on the Map pane canvas as boards 83 to 99 (`docs/design/map-pane/`, the spec on board 97). The owner ruled that a chip carries the line's name as riders say it, not a code; the briefs are edited to match and now name their boards. The packages share the kit's Sheet, `islands/BayMap.tsx` and `pane/SystemStations.tsx`, so the map's run one after another:

| Order | Package | Issues | Starts after |
| --- | --- | --- | --- |
| 1 | [WP29 Kit groundwork](roadmap/wp29-kit-groundwork.md): the Chip, and the pane's loose ends | #241 #239 #243 | now |
| 2 | [WP27 The phone's sheet](roadmap/wp27-phone-sheet.md) | #247 | WP29 |
| ~~3~~ | ~~[WP26 A system's lists by line](roadmap/wp26-system-lists.md)~~ **withdrawn 2026-12-13**; #236 is closed by WP31 (the section below, which has the order now) | #236 | |
| 4 | [WP25 A card for any station](roadmap/wp25-station-cards.md) | #232 | WP26 |
| beside 2 to 4 | Alerts filter, with the Chip (board 84) | #235 | WP29 |
| any time | First paint and layout shift: Now, Ride, Station, Plan | #136 #256 #250 #226 | now |

## The map's lists become a view, Lines, 2026-12-13: three packages, and WP26 withdrawn

The owner first asked for the map's pane to be reordered (2026-12-10), then for its lists to be redrawn "the way metro maps are usually made": every line a stroke with its stops, joined where a rider can change, trains on the lines, a train or a station picked from the one picture, across all six systems, with nothing drawn behind it and a switch for every line. The rulings, each set against what `main` does and with what follows, are in [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](superpowers/specs/2026-12-13-map-lines-view-notes.md). **A canvas was asked for first**, with [`docs/design/lines-view-brief.md`](design/lines-view-brief.md), and it is drawn: "Map: Lines", exported 2026-12-13 into [`docs/design/lines-view/`](design/lines-view/README.md); the three briefs name their boards and each line the canvas changed. A layout tool was tried on the network file the same day; what it gave, and the drafts the layout starts from, are in [`docs/design/lines-view/`](design/lines-view/spike/README.md).

| id | package | notes | issue | starts after | est. size |
| --- | --- | --- | --- | --- | --- |
| WP30 | [Lines, the Bay's six systems as one diagram](roadmap/wp30-lines-diagram.md): the hand-kept layout and its check, the drawing at three sizes, the fourth view at `/map/lines/`, without script too | 1 to 4 | #268 | now | ~2,000, a third of it the layout |
| WP31 | [Lines, live](roadmap/wp31-lines-live.md): trains on the lines, a train or a station picked from the picture, one line stop by stop as a strip of real buttons | 5, 6 | #269 #236 | WP30, WP29, WP27 | ~2,500 |
| WP32 | [A switch for every line, in step with its system's](roadmap/wp32-line-switches.md): line chips in each system's card, one state for both pictures; On the map first in the pane | 1, 7 | #270 | WP29 | ~1,200 |

**WP26 is withdrawn.** Its lists inside a system's card (boards 87 to 89) are not built; its Chip, its `lineLabel`, its train rows and its stops with other-line chips (board 90) are used by WP31 and WP32. Its brief stays, marked. **WP25 (#232) changes by one line**: the Lines view's strip is a second way in to a station by keyboard, and the two meet at the `?stop=` pick.

The order now, for the map:

| Order | Package | Issues | Starts after |
| --- | --- | --- | --- |
| 1 | [WP29 Kit groundwork](roadmap/wp29-kit-groundwork.md) | #241 #239 #243 | now |
| beside 1 or 2 | [WP30 Lines, the diagram](roadmap/wp30-lines-diagram.md) | #268 | now |
| 2 | [WP27 The phone's sheet](roadmap/wp27-phone-sheet.md) | #247 | WP29 |
| beside 2 | [WP32 A switch for every line](roadmap/wp32-line-switches.md) | #270 | WP29 |
| 3 | [WP31 Lines, live](roadmap/wp31-lines-live.md) | #269 #236 | WP30, WP29, WP27 |
| 4, or beside 3 | [WP25 A card for any station](roadmap/wp25-station-cards.md) | #232 | WP27 |

WP30 owns new files and a few lines of `islands/BayMap.tsx`, so it runs beside WP29 and WP27. WP32 and WP27 both touch `islands/BayMap.tsx`; WP31 and WP32 meet at which lines are drawn (WP32 owns the state, the Lines view reads it); WP31 and WP25 meet at the station's pick. Whoever merges second rebases. Sizes are estimates.

**Built, 2026-12-14, in one run on one branch** (one pull request for #268, #269, #270 and #236; its draft description is [`docs/handoff/lines-run.md`](handoff/lines-run.md)): WP30, then WP32, then WP31, in that order rather than side by side, with each package's commits in its brief's milestone order. Of WP29 only item 1 was built, the kit's Chip (drawn as board 27 of "Map: Lines" has it: a pressed chip keeps its ground and gains an ink border, a filled dot and a check), with TrainMark's `color` for WP31; #241, #239 and #243 stay open, WP29's. WP27 (#247) was not built, so the Lines view uses the phone's sheet as `main` has it, and nothing a board shows of a dragged sheet is there yet. WP25 (#232) was not built, so a station picked on the Lines drawing opens board 2's station card at the top of the Lines pane (in the sheet under 900px), and the two meet at `?stop=` when WP25 comes. Each package's handoff says what was built, every (call), every difference from the canvas and each "Done when" box: [`lines-diagram.md`](handoff/lines-diagram.md), [`line-switches.md`](handoff/line-switches.md), [`lines-live.md`](handoff/lines-live.md). What waits for the owner: the phone and Pages-preview boxes of all three, and the three things board 29 leaves to the owner, built as drawn.

Owner steps:

- **The issues are open**: #268, #269 and #270, each its brief. #236, #232 and #247 each carry a comment of 2026-12-13 saying what changed; where an older issue's body and a brief disagree, the brief wins.
- **The canvas is drawn and exported** (2026-12-13): "Map: Lines", 38 boards, in [`docs/design/lines-view/`](design/lines-view/README.md). The three briefs and their issues name their boards and each line the canvas changed. Its board 29 leaves three things to the owner, built as drawn until the owner says otherwise: the feed's odd names as listed, twelve Muni stops on no line's list left undrawn, and the uneven top of Caltrain's spine.
- It needs no new secret, no new 511 requests and no new dependency: the layout tool was run once, by hand, and is in no build.

To hand one off: `Do issue #<n>. Read CLAUDE.md first, then the issue and the brief it names; together they are your whole brief.`

Not cut, and why: the tabs and folded lists the owner first asked for in the pane (replaced by this view on 2026-12-13); Caltrain's own lists moving into its card (board 89; the Lines view's strip is where a line's trains and stops are read now).

## After the first release

Unchanged from `docs/threads.md` › Phase 5. Don't build any of it without the owner.
