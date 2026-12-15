# The Lines run: a draft of its one pull request

A draft of the description for the one pull request the owner opens by hand from this branch to `main`. Suggested title: "map: Lines, the Bay's six systems as one diagram, live, with a switch for every line". Delete this file once the pull request is open (its text is below, from `.github/pull_request_template.md`).

---

Closes #268, closes #269, closes #270, closes #236

## What changed

Three work packages and the one kit part they need, built in order on one branch (the briefs' "one package per thread" and "if it has merged" lines are settled by the order). Each package keeps its own commits, in its brief's milestone order. Handoffs: [`lines-diagram.md`](lines-diagram.md) (WP30), [`line-switches.md`](line-switches.md) (WP32), [`lines-live.md`](lines-live.md) (WP31).

**The kit (WP29 item 1, and WP31's kit change)**
- `79fdcfe` kit: the Chip (`packages/ui/src/components/Chip/`): a real `<button>`, 36px in a 44px hit area; a toggle with `aria-pressed` when `pressed` is given, drawn as board 27 of "Map: Lines" has it (ink border, filled dot and a check; unpressed dashed with a hollow dot), a plain action chip without it. README, `preview.html`, `packages/ui/test/chip.test.tsx`, `docs/kit.md`.
- `fca9358` kit: TrainMark takes a line's own colour (`color`, set as `--ct-tmk` in every state).
- `e200a1c` kit: SystemCard holds its lines' chips while pinned open (`chips`), for WP32.
- Nothing else of WP29 is built: #241, #239 and #243 stay open.

**WP30 (#268): Lines, the diagram and the view**
1. `26f4a21` the layout's shape, loader, check and untuned import (`packages/data/diagram/`, `@caltrip/data/diagram`, `tools/map/check-assets.mjs`, `docs/design/lines-view/import-layout.mjs`).
2. `73860c2`, `3b49599` the layout tuned by hand.
3. `67c9a87`, `a86b38c` the model and the SVG drawing at three sizes (`apps/web/src/baymap/lines/`).
4. `90cd742` the view: `/map/lines/`, the fourth shortcut (Bay, Lines, Area, Station; the control 320 × 44), scrolling, size by the zoom buttons and keys, the systems, the link from Bay.
5. `2bd2f22` browser tests, its `qa:browser` route and `docs/map.md`; then review fixes `74f663b`, `17457fd`, `27d49a2`, and stage 5's fix (the Lines sheet's stand-in keeps its link with script, so the server-rendered body is reached by keyboard; its browser test).

**WP32 (#270): a switch for every line**
1. `35a28f4` the state and the one rule. 2. `e200a1c` (kit) and `66edc02` the chips and the card's words. 3. `523c307` the map follows; a pick let go. 4. `606a8bf` the Lines view follows. 5. `854bec8` On the map first. 6. `9ec0b50` browser tests and docs; review fixes `20ba33f`, `4ba6bd8`, `a7f172b`, `245bae3`, `77e1026`, `e5940a9`, `ec2c902`.

**WP31 (#269, #236): Lines, live**
1. `96bd662` every system's trains on their lines. 2. `dd1e377` the pick: a train, a station (`?stop=`), a line. 3. `534e756` the strip's stops, its select and the other lines' chips. 4. `ac52dd1` the strip's trains. 5. `412f853` size by gesture, `2e9864f` the phone's sheet and where it opens. 6. `594e3f3` browser tests and docs; then review fixes, `976c4ae` to `e90463a`.

The branch also carries the run's own `ops/zeroshot/` commits (`97732ea`, `4b9d0f6`, `0d3d02b`, `5aeab30`) and a merge of the stage-4 worker's branch (`07abced`). They change nothing the site ships; drop them from the pull request if the owner prefers.

## How it was verified

Run on the owner's Mac at the end of the run (stage 5), Node 24.23 against the pinned 26 (pnpm warns "Unsupported engine" on every command; CI runs 26):

- [x] `pnpm build` (exit 0, "281 page(s) built") and `pnpm check` (exit 0: `@caltrip/data` 140 tests, `@caltrip/ui` 316 tests, `apps/web` "Test Files 66 passed (66) · Tests 1109 passed (1109)", `astro check` "0 errors", "3 hints", "map assets ok: diagram layout 285 stations (12 omitted), 15 joins, 4 ties, 31 lines", "script-size: 281 pages at or under 70 KB gzip (largest /map/ 69.4)"); `pnpm ds:build` ("built 46 components").
- [x] The `e2e` job's build (`PUBLIC_E2E=1`, `PUBLIC_LIVE_URL=http://live.test`) and `pnpm --filter @caltrip/web e2e`: "425 passed (5.9m)", "48 skipped" (46 of them `map-parity.spec.ts`, which runs only with `PARITY=1`, and two viewport skips `main` has too); none failed or was flaky. Screenshots and axe (WCAG 2.2 A/AA) at 390×844 and 1440×900 in both themes are in the Lines specs.
- [x] `pnpm qa:browser --no-js` (its routes include `/map/lines/`) on the `e2e` build: three full runs in a row, two with CI's `--at 2026-12-17T17:57:00-08:00`, each "72 runs in 17 s: all clean". Before stage 5's fix, every full run had a 390×844 `/map/lines/` row with `scrollable-region-focusable` on the sheet's body, because the server-rendered stand-in had nothing focusable until the island hydrated (`lines-diagram.md` › Known bugs). `e2e/map-lines.spec.ts` now holds the island back and checks that state.
- The `e2e` run also showed no failure of `map-trains.spec.ts:213`. The acceptance review saw that test fail ("Cannot fast-forward to the past") while other browsers were running; it is unchanged from `main`.
- `pnpm live:test` not run: nothing in `services/live` changed.
- [ ] **Not checked here:** the pull request's Pages preview, and anything on a real phone (below).

## Script per page

gzip, inline scripts included (`apps/web/scripts/script-size.mjs`), against `main` before the run:

| page | without `PUBLIC_LIVE_URL` | `e2e` job's build (`PUBLIC_LIVE_URL=http://live.test`) |
| --- | --- | --- |
| `/map/` | 70,013 → 71,096 B (+1,083) | 70,684 → 71,660 B (+976) |
| `/map/palo-alto/` | 67,970 → 68,800 B (+830) | 68,652 → 69,364 B (+712) |
| `/map/palo-alto/platforms/` | 64,965 → 65,792 B (+827) | 65,681 → 66,357 B (+676) |
| `/map/lines/` | new, 61,712 B | new, 62,277 B |

The column without `PUBLIC_LIVE_URL` was measured before stage 5's fix. The fix moved the `e2e` figures by 0 to 5 B.

Each package held its own limit (WP30 ≤ 500 B on `/map/`, an Area and a Station page; WP32 ≤ 500 B on `/map/`; WP31 ≤ 300 B on any map page but Lines); the per-package figures are in `docs/map.md` › Performance budget. `/map/` in the deploy's kind of build is **20 B under** the 71,680 B cap that `e2e/script-size.spec.ts` holds. The deploy's Sentry loader (`components/Sentry.astro`, added when `PUBLIC_SENTRY_DSN` is set) is in no measured build, so the owner should measure a deploy's `/map/`.

## What is illustrative

- The browser tests' trains are the committed fixtures (`apps/web/e2e/fixtures/`, the production service's views of Nov 26, 2026), served only to the tests; the site never serves them.
- The diagram's layout is a hand-made picture: where a station sits on it says nothing of distance or time. Every stop, line, name and connection on it is the network file's.
- No new time, count or place is shown that the published schedule or the 511 feed doesn't give; the strip and the cards say which each is.

## Left over

- **On a phone, on the Pages preview** (the boxes the handoffs list as not checked here): the diagram scrolls both ways under a finger and the page behind it doesn't (WP30); Muni's N chosen, one of its trains picked from the strip and one from the diagram, with the phone and browser named (WP31); the ferries' twelve chips in the sheet at half and full (WP32).
- **On the preview at all:** the Pages preview URL comes in a comment a few minutes after the push; open `/map/lines/` there and tick the box above.
- **The owner's questions** board 29 leaves open, built as drawn: the feed's names as listed ("Sfo", "Oak", "19TH St Oakland"); twelve Muni stops on no line's list left undrawn; the uneven top of Caltrain's spine.
- **Not built, by the run's task:** WP29 beyond the Chip (#241, #239, #243), WP27's sheet (#247), WP25's station card (#232). The Lines pane's station card (board 2) stands in for WP25's until it comes; the two meet at `?stop=`.
- No issues were opened by the run; the handoffs list what they found outside its paths.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
