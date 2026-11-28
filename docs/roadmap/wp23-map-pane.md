# WP23 Map, second pass C: the pane

Labels: `map`, `screen`, `kit`, `a11y`. Branch: `thread/map-pane` from `main`. Agent: Claude (canvas).

You are one thread building the map's side pane to its design. The pane on `main` follows a prototype's layout; Claude Design has since drawn it properly (`docs/design/map-pane/`, canvas "Map pane"), and the brief has since grown by five asks from the owner's use of the map, which that canvas is to answer next. You build all of it: the designed pane, a pane that can be put away, each system as a card that opens to its own legend, and a picked train that turns into a glyph for its kind. Read `CLAUDE.md` (Component rules and Motion), `docs/map.md` › The sheet, `docs/design/README.md`, `docs/design/map-pane/README.md` and its boards, the brief (`docs/design/map-pane-brief.md`), issue #190, and the notes this comes from: [`docs/superpowers/specs/2026-11-27-map-second-pass-notes.md`](../superpowers/specs/2026-11-27-map-second-pass-notes.md) › notes 5, 6 and 8.

**Depends on:** the canvas's answer to the brief as it now stands (asks 3 to 7), exported into `docs/design/map-pane/` (the README's export date will be after 2026-11-27 and its boards will include the system card, the collapsed pane and the picked badge). If it isn't there, say so on this issue and stop: the owner asked for this at the design's fidelity. Also WP21 merged (three shortcuts, the ring). Runs alongside WP24, which adds the train card; both touch `apps/web/src/baymap/sheets.tsx`, so rebase on `main` before the PR.

## What to build

1. **The designed pane.** The Bay and Area panes at 1440 and the sheet at 390 (peek, half, full), every state on the canvas, in both themes. The canvas's spec board is the measure; `docs/map.md` › The sheet is rewritten to match.
2. **A pane that can be put away (note 5).** A real button with `aria-expanded` collapses and expands the desktop pane. The map's padding follows, so the camera Glides and the same place stays in the middle of what is visible; the map's controls travel with the edge. Collapsed, the pane's content is out of the tab order, and a picked train shows in the compact glance the design gives for it. The choice is kept on the device (`localStorage`, `caltrip.mapPane`). The phone's sheet is unchanged.
3. **Each system is a card that opens to its own legend (note 6).**
   - Collapsed: glyph, name, count and source, switch.
   - On a pointer device, hover expands it after a short rest (150 ms to start, or the canvas's figure) and leaving collapses it; a click pins it open until clicked again. The switch is its own control and neither expands nor pins.
   - Touch and keyboard: a tap, Enter or Space toggles, which is the same as pinning.
   - Expanded: that system's lines by name and colour, the train marks it can ever show (BART's are always estimated, and its card says BART publishes stop times, not positions), its stop marks, and how often it is asked ("Positions from 511, about every minute").
   - Nothing lurches under the pointer: follow the canvas's answer for how a card opens without moving the ones below it out from under the cursor.
   - **One general key stays, for freshness**, defined in time (a halo is the age of the report, the same for every system). The station key folds into Caltrain's card. Train marks and stop marks are never one mixed list.
4. **Each system's own interval, from the service.** The `network` view carries one `everySeconds` today. Each entry of `systems` gains its own (Caltrain's positions, the regional positions, BART's stop times), so a card can say how often its system is asked. Additive: nothing else on the wire changes.
5. **A picked train becomes its kind (note 8).** Four glyphs in the kit, original drawings told apart by shape: a commuter train (Caltrain, regional rail), a metro train (BART), a light-rail car (VTA, Muni Metro), a boat (ferries). **They are not and must not resemble any agency's logo.** Picking a dot grows it into a badge with its glyph, in the system's colour, with the picked pulse round it (Arrive in, Depart out; reduced motion swaps at once). Only one train is picked at a time, so the badge is one element over the map. The same glyphs head each system's card.

## You own

- `apps/web/src/baymap/sheets.tsx`, `BayMap.module.css`, `ConnectionsLive.tsx`, `TrafficRow.tsx`, `chips.ts`, the pane and picked-mark parts of `apps/web/src/islands/BayMap.tsx` and `controller.ts`, and their tests
- `packages/ui/src/components/SystemRow/**` (or a new `SystemCard` beside it), `packages/ui/src/components/Icon/**` for the four glyphs, `MarkKey`, `Sheet` only if the design needs it, with READMEs, previews and tests
- `services/live/internal/netview/{types.go,network.go}` and its tests, `packages/data/src/live/views.ts`, for the one new field
- `apps/web/e2e/**`
- `docs/map.md`, `docs/kit.md`, `docs/handoff/map-pane.md`

## Milestones (one commit each, one PR at the end)

1. The four glyphs (kit).
2. The system card (kit), with every state on the canvas.
3. Each system's interval in the `network` view.
4. The Bay pane and sheet to the design.
5. The Area pane and sheet to the design.
6. Collapse and expand, with the map following.
7. The picked badge and its transition.
8. Browser tests, canvas parity, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check && pnpm ds:build && pnpm live:test` green; `/map/`'s first script at or under 70 KB gzip and Lighthouse no worse than `main`'s.
- [ ] Side by side with the canvas at 1440×900 and 390×844 in both themes, for every board: the screenshots are in the PR next to the board's picture, and every difference is listed with its reason.
- [ ] Collapsing the pane leaves the same map point centred in the visible map (a browser test checks a station's screen position relative to the visible centre before and after), moves no control off screen, and survives a reload.
- [ ] A system card opens on hover after its rest and closes on leaving; a click pins it; the switch does neither; sweeping the pointer down all six cards never opens one the pointer isn't resting on (a browser test moves the pointer through them at speed).
- [ ] With keyboard alone: every card can be opened, pinned and switched, the pane collapsed and expanded, and focus is never lost into hidden content. A screen reader hears a card's state change once.
- [ ] Each card says how often its system is asked, from the service's figure, and which marks it can show. There is one general freshness key and no second train key.
- [ ] Picking any train turns its dot into the badge for its kind; closing turns it back; with reduced motion nothing animates. No glyph resembles an agency mark (the PR shows the four at 16, 20 and 28px in both themes).
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean at both sizes in both themes with a card open, with the pane collapsed, and with a train picked.
- [ ] Kit additions each have a README and a preview, in their own commits.
- [ ] Checked on the PR's Pages preview with a mouse, a keyboard and a touch screen.
- [ ] `docs/handoff/map-pane.md` from the template.

PR titled "map: the pane to its design, with system cards and a pane that folds away", closing this issue and #190. Don't republish the Design System.
