# The Lines run: a draft of its one pull request

A draft of the description for the one pull request the owner opens by hand from this branch to `main`. Suggested title: "map: Lines, the Bay's six systems as one diagram, live, with a switch for every line, and the owner's seven review points". Delete this file once the pull request is open (its text is below, from `.github/pull_request_template.md`).

---

Closes #268, closes #269, closes #270, closes #236

## What changed

Three work packages and the one kit part they need, built in order on one branch (the briefs' "one package per thread" and "if it has merged" lines are settled by the order). Each package keeps its own commits, in its brief's milestone order. Handoffs: [`lines-diagram.md`](lines-diagram.md) (WP30), [`line-switches.md`](line-switches.md) (WP32), [`lines-live.md`](lines-live.md) (WP31).

**The kit (WP29 item 1, and WP31's kit change)**
- `79fdcfe` kit: the Chip (`packages/ui/src/components/Chip/`): a real `<button>`, 36px in a 44px hit area; a toggle with `aria-pressed` when `pressed` is given, drawn as board 27 of "Map: Lines" has it (ink border, filled dot and a check; unpressed dashed with a hollow dot), a plain action chip without it. README, `preview.html`, `packages/ui/test/chip.test.tsx`, `docs/kit.md`.
- `fca9358` kit: TrainMark takes a line's own colour (`color`, set as `--ct-tmk` in every state).
- `e200a1c` kit: SystemCard holds its lines' chips while pinned open (`chips`), for WP32. (Since the owner's review the card has no peek and no pin, and holds only its chips: below.)
- Nothing else of WP29 is built: #241, #239 and #243 stay open.

**WP30 (#268): Lines, the diagram and the view**
1. `26f4a21` the layout's shape, loader, check and untuned import (`packages/data/diagram/`, `@caltrip/data/diagram`, `tools/map/check-assets.mjs`, `docs/design/lines-view/import-layout.mjs`).
2. `73860c2`, `3b49599` the layout tuned by hand.
3. `67c9a87`, `a86b38c` the model and the SVG drawing at three sizes (`apps/web/src/baymap/lines/`).
4. `90cd742` the view: `/map/lines/`, the fourth shortcut (Bay, Lines, Area, Station, and Lines, Bay, Area, Station since the owner's review; the control 320 × 44), scrolling, size by the zoom buttons and keys, the systems, the link from Bay.
5. `2bd2f22` browser tests, its `qa:browser` route and `docs/map.md`; then review fixes `74f663b`, `17457fd`, `27d49a2`, and stage 5's fix (the Lines sheet's stand-in keeps its link with script, so the server-rendered body is reached by keyboard; its browser test).

**WP32 (#270): a switch for every line**
1. `35a28f4` the state and the one rule. 2. `e200a1c` (kit) and `66edc02` the chips and the card's words. 3. `523c307` the map follows; a pick let go. 4. `606a8bf` the Lines view follows. 5. `854bec8` On the map first. 6. `9ec0b50` browser tests and docs; review fixes `20ba33f`, `4ba6bd8`, `a7f172b`, `245bae3`, `77e1026`, `e5940a9`, `ec2c902`.

**WP31 (#269, #236): Lines, live**
1. `96bd662` every system's trains on their lines. 2. `dd1e377` the pick: a train, a station (`?stop=`), a line. 3. `534e756` the strip's stops, its select and the other lines' chips. 4. `ac52dd1` the strip's trains. 5. `412f853` size by gesture, `2e9864f` the phone's sheet and where it opens. 6. `594e3f3` browser tests and docs; then review fixes, `976c4ae` to `e90463a`.

**The owner's review of 2026-12-15: seven points** ([`lines-owner-review.md`](lines-owner-review.md), with every override of the canvas and the briefs and the ferry names before and after)
1. `e0dba1c`, `5bfae1f` the shortcuts read Lines, Bay, Area, Station.
2. `813ccca` a pick's card lets it go by one named close mark; `b74fea9` focus after it (or Escape) goes back to its row even while the pane shows On the map, by showing Line first.
3. `1110891` ferry terminals named at the Lines size only where they connect, their drawn names shortened by one tested rule (full names kept for a screen reader), and no name touching a stroke, a tie or another name with every system on.
4. `a7363bc` the diagram pans under a mouse or pen drag, with no scrollbars drawn; `819fe24` types its test; `9d72b12` a press released off the diagram ends there, so a hover after it never pans.
5. `df6373a` (kit) and `39cae1c` a system's card opens only when pressed; no hover peek.
6. `5b44588` and `697105c` (kit) and `efcf019` one Key for every system under the cards; an opened card holds only its line chips.
7. `f408897` the Lines pane's two tabs, Line and On the map, under the pick's card; `b74fea9` leaving Lines puts the tab back on Line.

`e28b19c` tidies the review's comments (the ferry rule's docblock, MARKS's docblock, two spacing slips).

**The owner's review: stage 2 visual polish** ([`lines-owner-review.md`](lines-owner-review.md) › Stage 2, with before/after pictures in `docs/handoff/lines-owner-review/`)
- `c158920` tighten the Lines pane's tab-to-strip gap so both tabs start level and 390 px half-sheet shows the chooser.
- `1e61c86` pad strip rows, align train marks, inset the line chooser's chevron, and keep Caltrain stop rings clear of the spine.
- `736f0d2` align train marks in the Key, picked card and freshness key, separate systems in Key, and add hover ground to close marks.
- `b3d9c25` keep diagram line labels 14 px clear of station names when room allows (fixing "Embarcadero BART / BART …") and balance the Water Shuttle terminals' vertical gap at Whole network.

The kit's SystemCard changed three times here (`df6373a`, `5b44588`, `697105c`), each with its README, `preview.html`, tests and `docs/kit.md`.

The branch also carries the run's own `ops/zeroshot/` commits (`97732ea`, `4b9d0f6`, `0d3d02b`, `5aeab30`) and a merge of the stage-4 worker's branch (`07abced`). They change nothing the site ships; drop them from the pull request if the owner prefers.

## How it was verified

Run on the owner's Mac at the end of stage 2 (`b3d9c25`), Node 24.23 against the pinned 26 (pnpm warns "Unsupported engine" on every command; CI runs 26):

- [x] `pnpm build` (exit 0, "281 page(s) built") and `pnpm check` (exit 0: `@caltrip/data` "Tests  141 passed (141)", `@caltrip/ui` "Tests  303 passed (303)", `apps/web` "Test Files  66 passed (66)" · "Tests  1138 passed (1138)", `astro check` "0 errors", "3 hints", "map assets ok: … diagram layout 285 stations (12 omitted), 15 joins, 4 ties, 31 lines", "motion-css: ok (1 stylesheet(s) with all 7 keyframes; 281 page(s) load one)", "script-size: 281 pages at or under 70 KB gzip (largest /map/ 68.6)"); `pnpm ds:build` ("built 46 components").
- [x] Stage 2 Lines and pane browser specs on the `e2e` job's build (`PUBLIC_E2E=1`, `PUBLIC_LIVE_URL=http://live.test`) on port 4401 (`e2e/map-lines.spec.ts`, `e2e/map-lines-live.spec.ts`, `e2e/map-lines-trains.spec.ts`, `e2e/map-pane.spec.ts`, `e2e/map-modes.spec.ts`): "189 passed (3.4m)", zero failures and zero flakes. Stage 1 also ran the full `pnpm --filter @caltrip/web e2e` suite ("439 passed", plus `map-train-card.spec.ts --repeat-each 3` "51 passed").
- [x] `pnpm qa:browser --routes /map/lines/,/map/ --no-js` on the plain build: "16 runs in 9 s: all clean." (Stage 1 ran all routes: "72 runs in 19 s: all clean.")
- The code review's and acceptance review's runs saw `map-trains.spec.ts:369` fail once each under load (two suites at once on one machine) and pass on a repeat; it is unchanged from `main` but for a selector.
- `pnpm live:test` not run: nothing in `services/live` changed.
- [ ] **Not checked here:** the pull request's Pages preview, and anything on a real phone, with a real mouse or pen, or with a screen reader running (below).

## Script per page

gzip, inline scripts included (`apps/web/scripts/script-size.mjs`, `pnpm --filter @caltrip/web size`), at the end of the owner's review's stage 1:

| page | without `PUBLIC_LIVE_URL` | `e2e` job's build (`PUBLIC_LIVE_URL=http://live.test`) |
| --- | --- | --- |
| `/map/` | 68.6 KB | 69.1 KB |
| `/map/palo-alto/` | 67.3 KB | 67.8 KB |
| `/map/palo-alto/platforms/` | 64.3 KB | 64.9 KB |
| `/map/lines/` | 60.8 KB | 61.3 KB |

Before the review (the run's stage 5), `/map/` in the `e2e` build was 71,660 B, 20 B under the 71,680 B cap that `e2e/script-size.spec.ts` holds. The review took it to 69.1 KB: the kit's SystemCard lost its key and its peek, and the tabs, the Key's layout and the drag load with the Lines lazy part; `/map/` gained only the `ct-show` events. Each package's own limits and figures are in `docs/map.md` › Performance budget. The deploy's Sentry loader (`components/Sentry.astro`, added when `PUBLIC_SENTRY_DSN` is set) is in no measured build, so the owner should measure a deploy's `/map/`.

## What is illustrative

- The browser tests' trains are the committed fixtures (`apps/web/e2e/fixtures/`, the production service's views of Nov 26, 2026), served only to the tests; the site never serves them.
- The diagram's layout is a hand-made picture: where a station sits on it says nothing of distance or time. Every stop, line, name and connection on it is the network file's.
- No new time, count or place is shown that the published schedule or the 511 feed doesn't give; the strip and the cards say which each is.

## Left over

- **On a phone, on the Pages preview** (the boxes the handoffs list as not checked here): the diagram scrolls both ways under a finger and the page behind it doesn't (WP30); Muni's N chosen, one of its trains picked from the strip and one from the diagram, with the phone and browser named (WP31); the ferries' twelve chips in the sheet at half and full (WP32).
- **The owner's review** (`lines-owner-review.md` › Done when, the boxes not checked here): the drag with a real mouse and pen, the cards and the Lines tabs on a real phone, the Key with a screen reader running, and the owner's look at the stage 2 before/after pictures in `docs/handoff/lines-owner-review/`.
- **On the preview at all:** the Pages preview URL comes in a comment a few minutes after the push; open `/map/lines/` there and tick the box above.
- **The owner's questions** board 29 leaves open, built as drawn: the feed's names as listed ("Sfo", "Oak", "19TH St Oakland"); twelve Muni stops on no line's list left undrawn; the uneven top of Caltrain's spine.
- **Not built, by the run's task:** WP29 beyond the Chip (#241, #239, #243), WP27's sheet (#247), WP25's station card (#232). The Lines pane's station card (board 2) stands in for WP25's until it comes; the two meet at `?stop=`.
- No issues were opened by the run; the handoffs list what they found outside its paths.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
