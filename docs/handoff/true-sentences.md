# Handoff — `true-sentences` thread

Issues #240 (with #219, settled together as #240 asks), #224 and #234, one PR, one commit per issue in that order. Every
change is a sentence the map (and Now) could show that was untrue or unsourced in some state, or, for #234, a picture
that was. Each sentence is unit-tested for the state that makes it true and the one that used to make it false.

## Shipped

**#240 — the pane's last untrue sentences**

- **What the page has heard on a stream** is one rule: `apps/web/src/lib/live.ts` › `heardFrom`, its states in
  `apps/web/src/lib/heard.ts` (`waiting`, `unheard`, `answered`, `stale`, `none`; #234 adds `old`). `unheard` is the
  client's `fallback` status: 3 s without an answer, or a failure before the first view, or only this device's copy.
- **"511 has none right now"** (`lib/positions.ts` › `positionsNote`, its fourth argument): only once 511 has answered
  with a current view. Stale: "511's live positions aren't current." (not "had none": the service leaves a stale feed's positions out of the view) Connecting or unheard: "live positions from 511
  haven't reached the page yet." No live service (or a caller that doesn't say): the timetable alone. The map passes
  `heardFrom` of the stream Caltrain's positions come from (`network`, or `vehicles` with an older service); Now passes
  its `vehicles` stream's.
- **A late stream's cards** (`baymap/cardWords.ts` › `LIVE_UNHEARD`, `pane/systemKeys.tsx`, `pane/OnTheMap.tsx`):
  "Live data hasn’t reached the page yet" where they said "No live data right now". The `waiting` boolean through
  `bay.tsx` → `OnTheMap` → `cardNote`/`legendFor` is now `heard`.
- **A failed timetable load** names the timetable (`baymap/sheets.tsx` › `TIMETABLE_FAILED`, `untilTimetable`): "The
  timetable couldn’t load here. Every train is on the Timetable page." in the header, the lists and the Area, "The
  timetable couldn’t load here" in the glance and Caltrain's card.
- **The Station view's own timetable** (`baymap/timetable.ts` › `useTimetable` now returns `{ timetable, failed }`;
  `baymap/station.tsx`): the failed sentence instead of "Loading the timetable…" for ever.
- **Change here** (`baymap/ConnectionsLive.tsx`, `services/live/internal/netview/connections.go`): the page owns "No
  live times right now"; the service no longer sends it as the row's `note` (which now carries only a reason of the
  service's own). So "Its last usable report is N minutes old, so no times are shown." appears for a silent BART, VTA
  or Muni feed that has reported before (#240 named it "sent nothing for N minutes"; review on #254: the service also
  marks a feed stale when its latest response is rejected, so the words say the last usable report's age instead). A
  service from before this PR still sends the words as the note: the page reads that as no note (`reasonOf`), so
  either order of deploy is fine.
- **A card's system by the data's own key** (`baymap/area.tsx` › `systemOf`): 511's operator id on the card
  (`Connection.operator`, written by `tools/map/build-connections.mjs`), matched against the network file's
  `systems[].operators` (`baymap/server.ts` › `systemOperators`, an island prop `operators`). The scenario's Diridon
  cards carry theirs (`packages/data/src/fixtures/scenario-2026-10-22.ts`). The name match had also made the scenario's
  Amtrak card regional rail's; it is no system's now.
- **Small copy:** curly apostrophes in "Train N isn’t on the line right now" and "Not in this week’s data"; the two
  "nothing running" comments (`services/live/internal/netview/types.go`, `packages/data/src/live/views.ts`, and one in
  `network_test.go`).

**#219 — the interval without one** (`lib/positions.ts` › `reportInterval`): "every minute or so, and sometimes less
often" where it said the three-key figure. The map's Bay pane reads Caltrain's interval in one place, its network row's
(the figure its card's key gives), and the view's own field only from a service whose rows carry none
(`baymap/bay.tsx`). `AGEING_SECONDS` stays 90 (`baymap/chips.ts`): it is a report's age, said in time in the key, so it
holds with one key (a fetch about every 169 s): a mark then spends the latter part of each interval "getting old",
which it is.

**#224 — the Station sheet's notices** (`baymap/station.tsx`): the "From …" link and the Provenance line use
`lib/alerts.ts` › `alertsFrom` on the view's clock: "From 511 · Stale · 125 min", "This device's last copy from 511 ·
Stale · 12 min"; nothing about age from a service that doesn't send it.

**#234 — a network view far older than the page's clock** (`islands/BayMap.tsx`, `lib/live.ts` › `tooOld`,
`lib/heard.ts` › `SET_ASIDE_MINUTES`): a view more than 10 minutes behind the page's clock is set aside, judged at each
render on the page's clock (so one that ages in an open tab is set aside too), the `vehicles` stream's included. The
map and the list draw the timetable's Caltrain trains and no other system's; the header keeps the last report's age as
stale; the positions line says "511's last report is more than 10 minutes old, so it isn't used."; other systems'
cards "Live data is more than 10 minutes old"; the picked card of a train the timetable places says "No current report
from this train." (was "No report from this train yet.", untrue once a report was set aside). With no timetable, a
view that goes takes what it drew with it (`drewNetRef`; review on #254, with a browser test that fails without it).

**The fixture and the clock (#234).** Most browser tests fed the Thanksgiving fixture (`e2e/fixtures/network.json`,
11:43 AM) with the clock at `EVENING` (Dec 1, 5:57 PM) and no heartbeat. Rather than edit the recorded fixture,
`e2e/fixtures/marks.ts` adds `movedTo(view, at)` (every time in a view moved by one amount) and `EVENING_NETWORK`, the
fixture at `EVENING`. `map-pane.spec.ts` uses it. `map-trains.spec.ts` and `map-badge.spec.ts` already set the device
clock and the service's heartbeat to the fixture's own moment, so they keep the fixture as it is. The pinned defect test
in `map-trains.spec.ts` is inverted: the days-old view is set aside (the timetable's trains alone, no "reported", no
other system's marks, the header's "Stale · N min"), and the same view moved to `EVENING` is drawn as before.

## Stubbed or deferred

- **The glance's next-stop time names no source** (`baymap/pane/Glance.tsx`, #240's fifth item). Left as it is, as the
  owner asked: it matches the canvas, and whether to add a short cue is the owner's call, not made yet.

## Deviations from the spec

- **Two sentences beyond #240's list, in its files, by the same rule.** The Station sheet's "No live times from 511
  right now, so no train is shown at the platforms." now waits for the station stream to answer ("Live times from 511
  haven’t reached the page yet, …" until then), and Caltrain's card's failed-timetable note names the timetable
  (`pane/OnTheMap.tsx`), like the glance and header.
- **The picked card's "No report from this train yet."** (from the canvas, `docs/design/map-pane/source/Pane.dc.html`)
  is "No current report from this train.": data honesty over the board, since #234 can set a report aside.
- **`tools/map/build-connections.mjs` and `apps/web/src/map/data/connections.json`** are outside #240's listed paths:
  matching on the data's own key needs the data to carry it (CLAUDE.md: a package owns every layer it needs). The
  builder now writes `operator` after `agency`; the committed file got the field from the builder's own `AGENCIES`
  table (each display name is one id) without a 511 request, and is byte-identical to main's apart from it. The weekly
  `network-refresh` run regenerates it with the builder.

## Known bugs and rough edges

- **Only the map's network and vehicles views are set aside by age.** The picked train's own stream (`useLive(<n>)`,
  its card's next-stop time, which carries its `asOf`), an Area's `connections:` view (its departures drop once past)
  and Now's line at a glance aren't. None was in #234's paths.
- **The set-aside figure is a constant**, 10 minutes, well past the slowest polling interval (about 3 minutes with one
  key). If the service ever polls slower than that, it should move with it.

## Noticed outside scope

- #256: Lighthouse's LCP ≤ 2 s fails on `/ride/526/` and `/stations/san-jose-diridon/` on several recent deploys, this
  PR's among them, by up to about 150 ms: noise around the line, as #136 says of `/`. Not this package's pages.
