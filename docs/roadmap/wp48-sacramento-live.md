# WP48 Sacramento live: a recording first, the rest on the owner's ruling

Labels: `live`, `map`, `screen`, `data`. Branch: `thread/sacramento-live` from `main`. Agent: Claude Opus 5.6 at medium for the recording, high for the rest (owner, 2027-01-02); it needs Go. Issue: #314.

You are one thread finding out whether SacRT publishes live data for light rail, and building on what you find. The first milestone is a recording of SacRT's three feeds and a report to the owner. Nothing past it is built until the owner has ruled. Read `CLAUDE.md` (Data honesty, and the rules on the live service and on keys), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › Live data, and [`docs/live-service.md`](../live-service.md).

**Depends on:** the recording: nothing; start any time. Everything after it: WP46 merged and the owner's ruling on the issue. WP47 also changes how trains reach the screens; whoever merges second rebases.

**Know before you start:**

- SacRT's GTFS-Realtime feeds are `https://bustime.sacrt.com/gtfsrt/vehicles`, `/trips` and `/alerts`. They answer without a key, as protobuf. They are not 511's and spend none of its quota.
- Six fetches on 2027-01-02 between 01:09 and 04:21 PST, when no light rail runs, held up to 91 vehicles, none on a trip, every label a four-digit bus number; the trips and alerts feeds were empty. The host is SacRT's bus tracker. Whether light rail is in the feeds is not known.
- Light rail's routes are `507` (Gold) and `533` (Blue). Weekday service runs from 03:49 to after midnight.
- SacRT's licence allows use and redistribution, forbids using its trademarks with the data, and can be withdrawn without notice. It states no polling rate; find one in its terms or be gentle.
- The live service is one instance. BART's keyless feed (`feed.BARTTripUpdates`, `BART_FEED_URL`) is the precedent for a source that isn't 511. The service reads one network file (`NETWORK_PATH`) and no topic carries a region.
- `services/live/scripts/record.sh` is for 511 and uses its key. Don't start it. Don't start `pnpm live:dev` with a key.

## What to build

0. **If you are started outside those hours:** fetch the three feeds once, post what they hold on the issue as a first look, and open a PR with a `workflow_dispatch` workflow that records the hour and keeps it as an artifact, as `record-feeds` does for 511 (without any key). The owner runs it on two weekday mornings after merging; the fixture is committed from its artifacts.
1. **The recording, first and on its own commit:** the three feeds, one hour between 07:00 and 09:00 Pacific on each of two weekdays, no faster than once every 30 seconds, kept as a fixture. An hour in which the feeds are empty for buses too is an outage: record again.
2. **The report, on the issue:** for each hour, how many vehicles and trip updates carried trips of route `507` or `533`, whether positions came with trips, and whether any alert named light rail. Then stop and wait for the owner's ruling.
3. **If the owner rules that light rail is there:**
   - the service gains SacRT as a source (`SACRT_FEED_URL`, default the address above; set empty to switch it off), polled at the rate you found, and a network view for Sacramento beside the Bay's;
   - Sacramento's pages subscribe to their region's topics; the map's trains become live positions where the feed gives them and stay timetable positions where it doesn't; the pane, the station page and the card gain live times beside the scheduled ones;
   - alerts for light rail, if the feed carries them.
4. **If the owner rules that it isn't:** Sacramento's pages say that SacRT's public live feed carries no light rail, with the date it was last checked, and that the times are its published schedule. Leave the recording and a short note in `docs/live-service.md` on what to switch on if the feed ever carries trains. Build nothing else.
5. **Docs, `pnpm verify`, `pnpm live:test`.**

## Rules that hold

- What counts: trip updates give live times; positions with a trip give live positions; each is built only if it is there. A vehicle with no trip can't be told from a bus or put on a line, so it counts as not there.
- Every time and position says which it is, schedule or live. The sentence about SacRT's feed states what was seen and when, not more.
- The Bay's views, topics, wire format and 511 polling don't change. `pnpm live:test` passes with its expectations untouched.
- Exactly one instance in production. No key for SacRT; never touch or print a 511 key; never disguise traffic.
- If the live half passes 2,500 changed lines, cut it in two PRs: the service first, the screens second.
- Replay mode serves Sacramento's recording, so every check runs without the network.

## You own

- `services/live/**` (the SacRT source, the region's view, the fixture); `packages/data/src/live/**`
- `apps/web/src/lib/live.ts`; the live lines of the region object, the pane's scheduled departures part, the station page, the map's `place()` and card
- `docs/live-service.md`, `services/live/README.md`, `docs/handoff/sacramento-live.md`, your row in `docs/roadmap.md`

Not yours: the Bay's live views and their screens beyond what a region's topic needs; `tools/**`; the kit.

## Done when

- [ ] The recording is committed and the report is on the issue; the PR quotes the owner's ruling.
- [ ] `pnpm verify` green; `pnpm live:test` green.
- [ ] If live was built: in replay mode `/sac/map/` shows live trains from the recording, each labelled live, and a station's departures show live times beside scheduled ones; with the service down, both fall back to the schedule and say so. The PR says what the owner runs or sets after merging (the Fly.io deploy is a workflow).
- [ ] If it wasn't: the sentence with its date is on Sacramento's pages, the note is in `docs/live-service.md`, and no service code changed.
- [ ] The Bay's live specs pass untouched.

PR titled "Live: Sacramento's feeds recorded, and what they hold".
