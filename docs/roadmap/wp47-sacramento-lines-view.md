# WP47 Sacramento's Lines view

Labels: `map`, `screen`, `data`, `a11y`. Branch: `thread/sacramento-lines-view` from `main`. Agent: Claude Opus 5.6 at high (owner, 2027-01-02); drawing the layout wants patience. Issue: #313.

You are one thread giving Sacramento the Lines view: the layout becomes one per region, Sacramento's is drawn by you and checked, and the view reads a region, so `/sac/map/lines/` shows SacRT's two lines stop by stop. Read `CLAUDE.md` (Component rules, Motion, Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › The Lines view, [`docs/map/lines.md`](../map/lines.md), and [`docs/data/network.md`](../data/network.md) › Diagram.

**Depends on:** WP46 merged (trains from the schedule, which the strip shows). WP48's live half also changes how trains reach the screens; whoever merges second rebases.

**Know before you start:**

- The Bay's layout is one hand-kept file, `packages/data/diagram/layout.json` (`@caltrip/data/diagram`), on a 170 × 180 grid: a cell and a name side for every station, each line's path with its bends, bundles for runs that lines share, joins and ties between systems, and the Bay's water. It is server-only.
- `checkLayout` (`packages/data/diagram/check.mjs`, in `pnpm check`) fails on a missing or unknown station or line, a run not at 0, 45 or 90°, two marks in one cell, a stroke through a station it doesn't stop at, stops out of the network's order, and a bundle segment not on all its lines.
- `baymap/lines/server.ts` builds the model from that one layout and the Bay's network, and `/map/diagram.json` serves it. `lines/labels.ts` and `lines/names.ts` have rules written for Caltrain's spine; `lines/StationCard.tsx`, `LineStrip.tsx` and `strip.ts` each keep their own system order.
- When the Bay's weekly refresh adds or moves a station the check fails and the refresh PR opens as a draft.
- In Sacramento the Blue line runs roughly north to south and the Gold line west to east. They share track downtown, and six downtown stations are served in one direction only.

## What to build

1. **A layout per region:** the Bay's file where it is, read through the same door; Sacramento's beside it; `checkLayout` run on each against its region's network.
2. **Sacramento's layout,** drawn by you under the check's rules: all 55 stations, the shared downtown run as a bundle, each one-way station on its own run, names on the side that keeps them clear, and the Sacramento and American rivers as water if they help a rider place the lines.
3. **The view by region:** its diagram file (`/sac/map/diagram.json`), its systems and lines, and no Caltrain spine or Caltrain-only label rule where there is no main railway. The three copies of the system order become the region's.
4. **Trains on the strip** from the map's source: the timetable, labelled so.
5. **The way in:** Sacramento's map and home link to the Lines view now that it exists.
6. **The refresh:** Sacramento's weekly refresh runs the check on its layout and opens its PR as a draft when it fails.
7. **Docs, pictures, `pnpm verify`.**

## Rules that hold

- One Lines view. No test of a region's id.
- The Bay's layout file is byte-identical and `/map/lines/` is unchanged for a rider: its tests pass with their expectations untouched and its pictures match.
- The layout is a schematic, never a traced agency map, and uses no agency's mark.
- A line is told by its name as well as its colour; targets 44px; reduced motion has its twin.
- `/sac/map/lines/` under 90 KB gzip first script; the layout and the network are in no script.

## You own

- `packages/data/diagram/**`; `apps/web/src/baymap/lines/**`; `pages/map/lines.astro`, `pages/map/diagram.json.ts` and their Sacramento addresses
- The check's step in the region refresh workflow; the Lines links on Sacramento's home and map
- `apps/web/e2e/lines-region.spec.ts` (new); the Lines lines of `scripts/qa-browser.mjs`
- `docs/map/lines.md`, `docs/data/network.md` › Diagram, `tools/map/README.md` (what to do when the refresh fails on a region's layout), `docs/handoff/sacramento-lines-view.md`, your row in `docs/roadmap.md`

Not yours: `services/live/**`; the map's camera and controller beyond the link.

## Done when

- [ ] `pnpm verify` green (it runs `checkLayout` on both layouts); `pnpm qa:browser --routes /map/lines/,/sac/map/lines/` green at both sizes in both themes.
- [ ] Sacramento's layout has all 55 stations and both lines, with nothing in `omitted`.
- [ ] `git diff --stat` shows no change to the Bay's layout file; before-and-after pictures of `/map/lines/` in the PR.
- [ ] `e2e/lines-region.spec.ts` at both sizes: the diagram, picking a stop, the strip, the keyboard, reduced motion, without script.
- [ ] Axe clean on `/sac/map/lines/`, both themes.
- [ ] The owner has looked at the layout on the PR's Pages preview. Ask on the issue, and redraw what they strike.

PR titled "Lines: a layout per region, and Sacramento's Lines view".
