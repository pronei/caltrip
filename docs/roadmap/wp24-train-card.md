# WP24 Map, second pass D: a card for any train, and how it has run lately

Labels: `map`, `screen`, `live`, `data`, `infra`. Branch: `thread/train-card` from `main`. Agent: any; use a strong model, the history is easy to get subtly wrong.

You are one thread adding two things. On the map, resting the pointer on any train shows a small card about it. In the live service, a record of how each Caltrain train has run, so the card can say whether it was on time over the last 7 or 30 days. Read `CLAUDE.md` (the `services/live` paragraph and Data honesty), `docs/live-service.md`, `docs/handoff/live-systems.md`, `docs/handoff/trains-that-move.md`, and the notes this comes from: [`docs/superpowers/specs/2026-11-27-map-second-pass-notes.md`](../superpowers/specs/2026-11-27-map-second-pass-notes.md) › note 3.

**Depends on:** WP21 merged (it brings `/map/` back inside its budget; this must not push it out again). Runs alongside WP23, which rebuilds the pane; both touch `apps/web/src/baymap/sheets.tsx`, so rebase on `main` before the PR. If WP23's design for the card is in `docs/design/map-pane/` when you reach it, build to it; if not, build it plainly from kit tokens and components and say so in the handoff.

**Storage and secrets.** History is kept in Cloudflare R2 (free at this size; a Fly volume is not). The owner creates a private bucket and a token scoped to it and sets four Fly secrets: `R2_ACCOUNT_ID`, `R2_HISTORY_BUCKET`, `R2_HISTORY_ACCESS_KEY_ID`, `R2_HISTORY_SECRET_ACCESS_KEY`. Use those names; never print a value. The devbox has none: without them the service keeps history in memory only and says so in `/healthz`, and the tests use a fake store.

## What to build

### In the service

1. **What is recorded.** For each Caltrain train on each service day (Pacific; a train after midnight belongs to the day it started): the minutes late at its last stop, from 511's last prediction before it got there, and its worst lateness at any stop on the way. A train 511 marked cancelled is recorded as cancelled. A train the service never saw live that day is not recorded at all: the timetable alone is not an observation.
2. **Where.** One JSON object per service day, `days/YYYY-MM-DD.json`, a few kilobytes. Today's is rewritten every 5 minutes while trains are running and once more when the last train has finished: about 250 writes a day against a free allowance of a million a month. On start the service reads the last 30. Use the smallest client that signs S3 requests; not the AWS SDK.
3. **What is served.** `GET /history/trains`: one small file for every train, cached for an hour with an `ETag`:

```json
{ "asOf": "…", "since": "2026-12-03", "onTimeWithinMinutes": 5,
  "trains": { "522": { "d7": { "days": 5, "onTime": 4, "cancelled": 0, "medianLate": 2 },
                       "d30": { "days": 21, "onTime": 18, "cancelled": 1, "medianLate": 1 } } } }
```

   `days` is the days observed, not the days in the span. "On time" is within 5 minutes at the last stop to start with: find Caltrain's own published definition of on-time performance, use it if it differs, and cite it in `docs/facts.md`.
4. **It must not hurt the rest.** R2 being slow or down never delays a poll or a stream: writes happen off the poll path, failures are logged and retried at the next write, and the endpoint serves what is in memory. No secret, signed URL or signature reaches a log, Sentry or `/healthz`.
5. Caltrain only. BART, VTA and Muni have no timetable in the service and no train identity that lasts past the day; they get the card's live details and no history.

### On the map

6. **The card.** On a pointer device, resting on a train's dot or chip for 150 ms shows one card beside it: which train (Caltrain: service and number; others: system, line and destination where known), where it is in words, its next stop and time, how late it is now, how its place is known, and for a Caltrain train the timeliness block. It follows the train, keeps clear of the pane, the controls and the map's edge, and leaves when the pointer does. Hover doesn't pick; a click still does. Focusing a train's button with the keyboard shows the same card. There is only ever one, and it is not a tooltip for a screen reader: the train's button already says all of it in its label except the history, which is added to that label.
7. **The timeliness block.** A 7 days / 30 days choice (real radio buttons or the kit's segmented control), and for the chosen span words with figures: "On time 18 of 21 days · usually 1 min late", "Cancelled once" where true. Fewer than 3 days observed: "Not enough history yet". Until 30 days have passed since `since`, the 30-day view says "Since Dec 3". It always says where it comes from: "From 511's predictions as Caltrip recorded them". Late and on time are told apart by words, never by colour alone, and `signal` is not used for "late".
8. **The picked train's card** in the pane and sheet gains the same block, which is how a phone sees it: there is no hover on touch.
9. The file is fetched once, the first time a card or the block is shown, and the card's code loads with the map's lazy chunk.

## You own

- `services/live/internal/history/**` (new), and in `services/live`: the route in `internal/server/http.go`, the `history` line of `/healthz`, the hook in the poller that hands finished runs to it, the env in `cmd/live/main.go`, `fly.toml`'s comments, `README.md`
- `packages/data/src/live/**` for the file's type and a fetcher
- `apps/web/src/baymap/{TrainCard,history}.*` (new), the hover and focus handlers in `controller.ts` and `trainLayers.ts`, the timeliness block in `sheets.tsx`'s picked card, a few lines of `apps/web/src/islands/BayMap.tsx`, `words.ts`
- `apps/web/e2e/map-train-card.spec.ts` (new)
- `docs/live-service.md`, `docs/map.md`, `docs/facts.md`, `docs/handoff/train-card.md`

## Milestones (one commit each, one PR at the end)

1. Recording a day's runs, in memory, with tests on the replay.
2. The store: R2 behind an interface, with a fake for tests.
3. The aggregates and `GET /history/trains`.
4. The file on the page; the words for it.
5. The card on hover and focus.
6. The block in the picked card.
7. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check && pnpm live:test` green; `/map/`'s first script at or under 70 KB gzip and Lighthouse no worse than `main`'s.
- [ ] Go tests pin: a train's lateness is taken from the last prediction before its last stop, not one made after; a run across midnight lands on the day it started; a cancelled train counts as cancelled, not late; an unobserved train isn't counted; the median of an even number of days; 7 and 30 days counted in Pacific days; a restart mid-day doesn't double-count a train.
- [ ] With the store failing or hanging, every poll and stream is on time and the endpoint still answers (a test with a store that blocks).
- [ ] No log line, error or `/healthz` field holds a secret or a signature (a test greps them after a failed write).
- [ ] Without the four secrets the service starts, records in memory, and `/healthz` says history isn't being kept.
- [ ] The card shows for Caltrain, BART, VTA, Muni and ferry trains with what each can honestly say; only Caltrain's has history.
- [ ] Each wording is tested: on time most days, usually late, cancelled, not enough history, since a date.
- [ ] The card never covers the pane or a control, follows a moving train, and there is never more than one; a browser test checks each at 1440×900.
- [ ] Keyboard focus on a train shows the card; a screen reader hears the history in the train's label; on a touch screen nothing appears on tap except the pick, whose card has the block.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at 390×844 and 1440×900, light and dark, with a card showing and with the block in the picked card.
- [ ] After the owner sets the secrets and merges: production's `/healthz` says history is being kept, an object for today is in the bucket, and after a day `/history/trains` has trains. Say what you saw in a comment; the 30-day view fills in over the following month.
- [ ] `docs/handoff/train-card.md` from the template, with Caltrain's on-time definition and its source.

PR titled "map: a card for any train, with how it has run lately", closing this issue.
