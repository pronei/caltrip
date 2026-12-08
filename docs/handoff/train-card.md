# Handoff — `train-card` thread (WP24, #205)

Written by the thread in its final PR. Scan-able, specific, with file paths. Delete at the end of the pass once the specs carry what is still true.

## Shipped

**In the service** (`services/live`; spec: `docs/live-service.md` › How each Caltrain train has run, Where history is kept; `services/live/README.md` › History).

- `internal/history/record.go`: what is recorded per train and service day, from the trip views each merge makes. Lateness at the last stop from 511's last prediction made before the time it predicted (`lateSec`, `predictedAt`, `arrivesAt`); the worst lateness at a stop reached, each stop's taken the same way (`worstSec`); `cancelled` for 511's `CANCELED` or a last stop `SKIPPED`. A run after midnight is its start day's (the merge's `serviceDate`). Trains 511 never named aren't recorded. One copy is folded once, and an older copy (a replay looping, a restart) is ignored.
- `internal/history/keeper.go`: in memory; reads the last 30 days, writes the days that changed every 5 minutes and once on shutdown, never a day not yet read, retries at the next tick; `/healthz`'s `history` line. `internal/history/file.go`: `GET /history/trains`, 7 and 30 Pacific service days with today, the median of an even count as the mean of the middle two, built from memory, an `ETag` that changes only with a figure.
- `internal/history/r2.go`: GetObject and PutObject on R2's S3 API, SigV4 by hand (no SDK), with errors that carry no secret. `store.go`: the `Store` interface and the `Fake` (fails or blocks on demand).
- Hooks: `internal/server/poller.go` (`Options.History`, `Observe` after each merge, `Health.History`), `internal/server/http.go` (the route), `cmd/live/main.go` (`newHistory`: the four `R2_*` secrets, in memory without them or in a replay), `fly.toml` (the owner's step, in its comments).
- Tests: `internal/history/*_test.go` (each rule on copies built in code, AWS's SigV4 example, R2 against a fake server, errors without secrets, read-before-write, retries, old days dropped, the aggregates in Pacific days, the median of an even number, the ETag), `internal/server/history_test.go` (the evening replay recorded, the route), `internal/server/history_store_test.go` (a restart mid-replay matches one process; a hanging store delays no poll, stream or request; a refused write leaves no secret in the logs or `/healthz`), `cmd/live/main_test.go` (with none, some or all four secrets).

**On the map** (spec: `docs/map.md` › A train's card).

- `packages/data/src/live/history.ts`, exported as `@caltrip/data/live/history`: the file's type, `parseTrainHistory`, `fetchTrainHistory` (a replay's only when asked).
- `apps/web/src/baymap/history.ts`: `loadHistory` (once per page) and the words (`timeliness`, `timelinessSaid`). `TrainCard.tsx`: the card and the `Timeliness` block. `TrainCard.place.ts`: `placeCard` and `CardIntent` (150 ms rest, 300 ms linger, train to train at once). `TrainCard.module.css`.
- `controller.ts`: the card's host placed every frame (`placeCard`), with a Glide on a new train or a flip; the pointer over chips and the card; `showCard` for focus. `trainLayers.ts`: `onHover` for the dots, never for a touch.
- `islands/BayMap.tsx`: the host, the history file on the first card or Caltrain pick, the 7 / 30 the page shares, focus and Escape on the pane's rows, the picked card's slot (through `bay.tsx` and `area.tsx`), `CARD_PARTS`. `words.ts`: `caltrainTitle`, and `trainSaid` ends with the history once loaded (`sayHistory`).
- Kit: `SegmentedControl`'s `pointerOnly` (its own commit, with README and preview).
- Browser tests: `apps/web/e2e/map-train-card.spec.ts` (17). Unit: `history.test.ts`, `TrainCard.place.test.ts`, `packages/data/test/live-history.test.ts`, `packages/ui/test/segmentedcontrol.test.tsx`.

**Caltrain's on-time definition**, which the file and the words use: "Trains are considered on-time if they arrive within less than six minutes of the scheduled arrival time at end-line locations (i.e. San Francisco, San Jose Diridon, and Gilroy)." Caltrain, *Executive Director's Monthly Report*, March 2026, p. 8 ([caltrain.com/media/36863](https://www.caltrain.com/media/36863/download?inline=)); the same in May 2026 ([caltrain.com/media/37156](https://www.caltrain.com/media/37156)). The same report, p. 9, counts trains "forced to terminate mid-run" as cancelled. Row in `docs/facts.md`.

## Stubbed or deferred

- **Production's history, after the owner's steps.** The owner creates the private bucket `caltrip-history` and a token scoped to it (object read and write) and sets `R2_ACCOUNT_ID`, `R2_HISTORY_BUCKET`, `R2_HISTORY_ACCESS_KEY_ID`, `R2_HISTORY_SECRET_ACCESS_KEY` on `caltrip-live`. Then, after the merge deploys: production's `/healthz` `history.kept` is `true`, an object for today is in the bucket within 5 minutes of a train running, and after a day `/history/trains` has trains. The thread checks that and says what it saw on #205. The 30-day view fills in over the following month; until then it says "Since <the first day>".
- **No history before the day this ships.** Nothing is backfilled: nothing was recorded.

## Deviations from the spec

- **On time is under 6 minutes, not within 5.** The brief started at 5 and asked for Caltrain's own definition if it differed; it does. The file says `onTimeUnderMinutes: 6` where the brief's example had `onTimeWithinMinutes: 5`.
- **A last stop 511 skips counts as cancelled**, not only a trip it marks `CANCELED`: Caltrain counts a train terminated mid-run as cancelled, and such a train has no lateness at its last stop.
- **Measured at each train's last stop**, as the brief says, where Caltrain measures at end-line stations: a train ending at Tamien is measured at Tamien. In `docs/facts.md`.
- **The words are the canvas's** (board 68, 74), where the brief and the canvas differ: "typically" for "usually"; cancelled days left out of the "of N days" count and said on their own line ("Cancelled once in these 7 days"). `days` in the file still counts them, as the brief's example does (21 days, 1 cancelled). Two states the canvas doesn't draw: "Not recorded yet" for a train with no day at all, and "How it has run isn’t available right now." without the file.
- **"Usually late at the worst stop" isn't served.** The worst lateness is recorded (`worstSec`) but the file serves only the brief's four figures.
- **The card's place keeps a side within its 12px of room**, where the canvas says it flips "only after 24px of overlap": 24px into a 12px margin would put it on the control. It never goes past the room.
- **The picked card's block lives in `pane/Picked.tsx`'s slot**, passed through `bay.tsx` and `area.tsx`. The brief named `sheets.tsx`, which WP23 emptied of the picked card. Those two files gained one prop each.
- **`CARD_PARTS`.** The island hands the lazy card the pane's parts it uses, instead of the card importing them, because Rolldown splits any module the lazy chunk reaches out of the pane's shared chunk into a chunk of its own (about 500 B each on `pnpm check`'s measure). Without it `/map/`'s first script grew 1.3 KB; with it, 0.7 KB (68.1 to 68.8 KB on `pnpm check`'s measure).
- **`@caltrip/data/live/history` is a new package entry**, for the same reason: exported from `live/browser`, the client sat in the first script.

## Known bugs and rough edges

- A card over another train keeps the pointer from that train until it goes (300 ms after the pointer leaves the train and the card). The busy-stretch rule puts the card on the side with fewer marks; it doesn't stop it covering one.
- `pnpm qa:browser` doesn't hover, so its screenshots have no card; `e2e/map-train-card.spec.ts` checks the card and runs axe with one showing.

## Noticed outside scope

- #242 (the Station page's first script carries the pane) was still open when the page milestones began; it was noted on #205. This package didn't need its room: `/map/` is 68.8 KB of the 70 KB cap after it.
