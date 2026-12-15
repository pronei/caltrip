# Handoff — `line-switches` (WP32, #270)

Written at the end of the Lines run (2026-12-14), which built WP30, WP32 and WP31 on one branch for one pull request; its draft description is [`lines-run.md`](lines-run.md). This is WP32's part: a switch for every line, in step with its system's, and On the map first in the Bay pane. The brief is [`docs/roadmap/wp32-line-switches.md`](../roadmap/wp32-line-switches.md); the design is boards 27 and 28 of "Map: Lines" (`docs/design/lines-view/`), with boards 32, 36 and 29.

## Shipped

- **The state** (`apps/web/src/baymap/systems.ts`: `LINES_KEY` = `caltrip.mapLines`, `loadLines`, `saveLines`, `isUsual` with lines): the lines switched off, by the network file's line id, a JSON array on the device, never in the address. A line the data gains later starts on; an id it no longer has, a line of a system that is off and a set holding every line of a system are dropped on load; blocked, full or odd storage gives every line on and the switches still work for the visit.
- **The one rule** (`apps/web/src/baymap/lineSwitch.ts` › `switched`): every change from either kind of switch, "Show the usual systems" included, goes through it. A line off leaves the rest drawn; a system's last line off switches the system off and forgets its lines; a line on while its system is off switches the system on with that line alone; a system's own switch gives every line or switches it off; the usual systems are the usual four with every line on. A system is never on with no line drawn. The phone's Systems button still counts systems (`systemsLabel`).
- **The chips** (`apps/web/src/baymap/pane/LineChips.tsx`, the kit Chip): in each system's card with more than one line, in the key's order (`byKeyName`), each with its line's own colour (its system's token where the agency publishes none), its label from `baymap/lineLabel.ts` ("Green", "N", "ACE", "Larkspur", "Water Shuttle"), its name "BART Green line, shown" / "…, hidden" and `aria-pressed`, in a group named "BART lines on the map" ("Ferry routes on the map"). Caltrain has none. Without script there are none, and each key lists its lines in plain markup as before.
- **The kit's SystemCard** gains `chips` (its own commit, `e200a1c`, with `README.md`, `preview.html`, `packages/ui/test/systemcard.test.tsx` and `docs/kit.md`): the chips sit under the head and switch while the card is pinned open, after the switch in the tab order, wrapping 8px apart; the key then leaves out its own Lines list. Since the owner's review of 2026-12-15 ([`lines-owner-review.md`](lines-owner-review.md), points 5 and 6) a card opens only by a press, is `rest` or `open` (no peek, no pin), and holds only its chips: the key left the cards for one Key under them, and Caltrain, with no chips, has no disclosure.
- **The card's words** (`cardWords.ts` › `cardNote`, `words.ts` › `systemNote`): "6 lines · 42 trains · estimated from BART’s stop times"; with some off "5 of 6 lines · 34 trains · …", the trains counted from the view's vehicles on the drawn lines; "12 routes · 7 boats · positions from 511"; off "Off · 6 lines". `setStatus` keeps its sentences.
- **The geographic map follows** (`network.ts` › `lineFeatures`, `stopFeatures`; `trainLayers.ts`; `soloStops.ts`; `controller.ts` › `setSystems(on, off)`): a line switched off loses its stroke, name, trains, its dots on a solo system's stations and any station only it serves. A line's own colour still needs its system on alone; Bay re-frames only when a system changes.
- **A picked train is let go** when its line alone is switched off, with one polite line: "BART’s Green line is off, so its train is no longer followed." ("The Larkspur - San Francisco Ferry route is off, so the boat is no longer followed.").
- **The Lines view follows** (`baymap/lines/live.tsx` › `drawnFor`): a line switched off loses its stroke, its name and the stops only it serves; a trunk names only the lines drawn; a join left with one system is that system's stop. Its runs stay for one Depart (Doors' 220 ms) over the new drawing; at once under reduced motion.
- **On the map first** (`baymap/bay.tsx`): the picked card, On the map, Caltrain trains now with its key, its positions line and the link to Lines, then the stations. `data-after-pick` is unchanged. The Area pane is unchanged.
- **Weight:** the rule, the chips, a card's words with some lines off and the let-go words are one chunk loaded after hydration (`baymap/lineParts.ts`); `e2e/map-modes.spec.ts` holds that no map page's first script carries the chips.
- **Tests:** `baymap/systems.test.ts` (the rule from every starting state, storage blocked, odd and naming a lost line), `baymap/lineLabel.test.ts` (labels unique within each system over the committed network file), `pane/LineChips.test.tsx` and `words.test.ts` (the chips and the notes with some lines off), `network.test.ts`, `trainLayers.test.ts` and `soloStops.test.ts` (a switched-off line left out), `packages/ui/test/systemcard.test.tsx`, `e2e/map-line-switches.spec.ts` (new), and the order cases in `e2e/map-pane.spec.ts`.
- **Pictures** (`docs/handoff/line-switches/`): BART's card pinned open with Green and Red off ("4 of 6 lines"), on the e2e build's evening fixture, `card-1440-light.png`, `card-1440-dark.png`, `card-390-light.png`, `card-390-dark.png`.

## (call)s built

- How the two switches agree (notes §7): as written, in `lineSwitch.ts` › `switched`.
- Kept on the device beside the systems, as the lines switched off, never in the address (`caltrip.mapLines`).
- "Show the usual systems" also puts every line back, and shows whenever a line is off; the Systems button counts systems.
- The status line under the cards keeps its sentences (`setStatus`).
- Bay's framing fits the systems that are on, not the lines.
- `lineLabel.ts` added here, as WP31's brief words it, because WP31 had not run yet; WP31 uses it as it is.

## Deviations from the spec

- **Since the owner's review of 2026-12-15** the peek is gone and an opened card holds only its chips ([`lines-owner-review.md`](lines-owner-review.md)); the note below is how WP32 left it.
- **The chips show while a card is pinned open, not at rest.** Board 27 draws each card with its chips and no key; the brief says "whenever the card is open". Built: the chips are in the card's box while it is pinned (with the key below them, less its Lines list); a peek, being `aria-hidden` and taking no pointer, keeps the plain list (a chip has to be a real button a rider can reach, which nothing in a peek is). The run's reading of "whenever the card is open"; for the owner.
- **The ferries' and regional rail's off notes** no longer name the operators ("Off · 12 routes", "Off · 2 lines" in place of "Off · San Francisco Bay Ferry, Golden Gate Ferry"): the canvas's rule that the note always counts lines, applied to every system.
- **On the Lines drawing the bundle beside a line switched off redraws closed at once**; board 29's Carry (320 ms) of the lines beside it is not built: the lanes are worked out per drawing, so the bundle is a new set of paths rather than the old ones moving (`lines/live.tsx` › `LiveDiagram`). The leaving line's Depart is built.
- **The first change after the page's own drawing has no Depart**: the live drawing replaces the server's already without the line.
- **The Area's chips** still judge by systems alone (`area.tsx` is outside WP32's paths); "Show the usual systems" there does not see a line switched off from the Bay pane.
- **Board 87** (a system's card holding its lists) is not built: WP26 is withdrawn. The chips take the place of the key's Lines list, which named the same lines; nothing else of board 87 is drawn.

## Done when

- [x] `pnpm build && pnpm check` green, `pnpm ds:build` green (the kit changed); `/map/`'s first script before and after: see below and `docs/map.md` › Performance budget. WP32 alone, gzip, inline scripts included: without `PUBLIC_LIVE_URL` `/map/` 70,488 → 70,971 B (+483, within its 500 B); in the `e2e` job's build 71,054 → 71,533 B (+479). The run's end against `main`: `/map/` 70,013 → 71,096 B, and 70,684 → 71,660 B in the `e2e` build (20 B under the cap).
- [x] Unit tests pin the rule from every starting state (all on, some off, the last line off, a line on from a system off, the system's own switch from each, the usual systems), storage blocked, odd or naming a lost line, the card's words with some lines off, and `lineFeatures` and the train layers leaving a switched-off line out.
- [x] Browser tests at 1440×900 and 390×844, both themes (`e2e/map-line-switches.spec.ts`): six chips pressed; Green off leaving five lines, no Green train and "5 of 6 lines"; the other five off switching BART off; Green on from there switching BART on with Green alone; BART's switch giving all six; a reload keeping the set; the pane's order.
- [x] With the keyboard alone: from the Systems switches into BART's card, a line off and on, every step visible, each chip's name and state (the spec's keyboard test reads the accessible names and `aria-pressed`). Not checked with a screen reader running.
- [x] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with a card open and some lines off.
- [ ] **Not checked here:** on the pull request's Pages preview on a phone, the ferries' twelve chips in the sheet at half and full. Needs a real phone and the preview.
- [x] `docs/map.md` › Systems says how the two switches agree and where the lines are kept; this handoff, with a card open in both themes at both sizes, every (call) and every difference from board 87.

## Known bugs and rough edges

- None found by this run's checks. `/map/` has 20 B of first-script budget left in the `e2e` build (see `docs/map.md` › Performance budget).

## Noticed outside scope

- The Area pane's "Show the usual systems" and its chips don't know about lines (`area.tsx`); an issue for the map's owner once this merges (not opened by the run, which opens no issues).
