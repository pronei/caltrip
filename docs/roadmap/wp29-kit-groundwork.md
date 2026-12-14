# WP29 Kit groundwork for the map's fourth pass: the Chip, and the pane's loose ends

Labels: `kit`, `map`, `a11y`. Branch: `thread/kit-groundwork` from `main`. Agent: any. Issues: #241, #239, #243.

You are one thread doing the small things the next four packages stand on. The kit gains one component, the Chip, which the map's line switches and its Lines view (WP32 and WP31, which took over from WP26 on 2026-12-13) and the Alerts filter (#235) both use. And three issues of loose ends from the map pane (#237) are closed, because they are in the files those packages build on: the kit's Sheet and SystemCard (#241), the pane's focus and motion (#239), and the Roads row (#243). Read `CLAUDE.md` (Component rules, Motion), the three issues, `docs/kit.md`, `docs/map.md` › The sheet and › Traffic, and the design: `docs/design/map-pane/`, boards 83, 85 and 86 (the Chip, every state, in both themes; `source/Chip.dc.html` and `source/pass4.css` have its markup and measurements) and the spec on board 97 (The chip, Motion, The small rulings).

**Depends on:** nothing unmerged. WP27 (#247) starts after this merges and builds on its Sheet.

## What to build

1. **Chip** (`packages/ui/src/components/Chip/`, new, in its own commit with `README.md`, `preview.html` and tests): one control, pressed or not.
   - Props: `label`, `name` (the accessible name, where it is longer than the label), `color` (a line's own colour; none for a filter), `count`, `pressed`, `disabled`, `onPress`. A real `<button>` with `aria-pressed`.
   - 36px tall in a 44px hit area; `radius-pill`; 14/20 700; `border` on `surface`. With a colour, a 14px dot leads it, cased 1.5px in the theme's ink. A count is in the mono face.
   - Pressed turns it over: `ink` ground, `surface` words, the dot kept and cased in `surface`. No word ever sits on a line's colour. Hover: `surface-2` and an `ink-3` border. Focus: the 3px `link` ring, 2px off. Disabled: dashed border, `ink-3` words.
   - A press Rolls its ground and words (180 ms), with a reduced-motion twin.
   - React 18 and 19; exported from the kit's index; `pnpm ds:build` green. Don't republish the Design System.
2. **#241**, every item: the Sheet at peek with a keyboard, its glance, its fold; SystemCard unmounted, removed while hovered, its upward peek; a `rest` duration in the motion tokens.
3. **#239**, every item, each kit change in its own commit.
4. **#243**, as the spec board rules it (proposed by the design; the owner may still change it on the issue): the switch stays enabled while traffic is unavailable; an old copy reads "From TomTom, 14 min ago · may be out of date"; only a change of state is announced (unavailable, back, out of date), never the ticking age.

## You own

- `packages/ui/src/components/{Chip,Sheet,SystemCard}/**`, `packages/ui/src/tokens/motion.json`, `packages/ui/src/index.ts`, their tests in `packages/ui/test/`, `docs/kit.md`
- The files #239 and #243 name in `apps/web`, their tests, `apps/web/e2e/map-pane.spec.ts` and `map-traffic.spec.ts`
- `docs/map.md` where behaviour changes, `docs/handoff/kit-groundwork.md`

## Milestones (one commit each, one PR at the end)

1. The Chip, with README, preview and tests.
2. #241's kit items, a commit each.
3. #239's items.
4. #243.
5. Browser tests, docs, handoff.

## Done when

- [ ] `pnpm build && pnpm check` and `pnpm ds:build` green; no map page's first script larger than `main`'s by more than 500 B, the figures in the PR.
- [ ] Kit tests pin the Chip: `aria-pressed` both ways, the accessible name with and without a count, no dot without a colour, disabled is not pressable, no transition under reduced motion.
- [ ] The Chip's preview shows every state on board 83 in both themes; the PR sets it beside the board.
- [ ] Every box in #241, #239 and #243 is ticked or answered on its issue with why not.
- [ ] `@axe-core/playwright` (WCAG 2.2 A/AA) clean on `/map/` at both sizes in both themes; `e2e/map-pane.spec.ts` and `e2e/map-traffic.spec.ts` pass.
- [ ] `docs/handoff/kit-groundwork.md` from the template.

PR titled "kit: the Chip, and the map pane's loose ends", closing #241, #239 and #243. Don't republish the Design System.
