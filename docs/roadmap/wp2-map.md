# WP2 Map, whole: kit components, real data, three tier fixes, production tiles

Labels: `pass-3`, `map`, `kit`, `infra`. Branch: `thread/map-whole` from `main`. Agent: Claude Code (the canvas comparison needs it).

You are one thread doing what `docs/threads.md` planned as tasks 2.5 and 3.4, plus #57. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/map.md`, `docs/kit.md` › Map, `docs/handoff/map.md` and issues #24, #25, #26, #57. The acceptance lists for 2.5 and 3.4 in `docs/threads.md` apply, except where this issue says otherwise.

**Depends on:** #63 and #61 merged. The R2 upload needs the owner's bucket and secrets (D4); everything else does not.

## You own

- `apps/web/src/map/**`, `apps/web/src/pages/map/**`, `apps/web/src/islands/LiveMap*`
- `packages/ui/src/components/PlatformPlan/**` and `packages/ui/src/components/Sheet/**`
- `tools/map/**`, `.github/workflows/tiles.yml`
- `docs/map.md`, `docs/handoff/map.md`

Don't edit `packages/data`. If a query is missing, keep a thin adapter in `apps/web/src/map` and open an issue labelled `data`.

## Milestones (one commit each, one PR at the end)

1. **Kit.** PlatformPlan gains `trackLabels` (29 stations publish no track numbers) and a per-train direction. Sheet gains a way to stay open with no Close, for the map only; its dialog behaviour elsewhere is unchanged (owner decision, 2026-10-29). README and `preview.html` updated for both.
2. **Stub swap.** Replace the 9 stubs in `apps/web/src/map/stubs` with `@caltrip/ui` and delete the folder.
3. **Real data.** Stations, trips and positions come from `@caltrip/data`. Delete `board.ts`, `scenario.ts`, `replay.ts`, `schedule.json` and `types.ts` from `apps/web/src/map/data`. `corridor.json` and `connections.json` may stay as labelled `tools/map` output.
4. **Tiers.** Fix #24 (Line), #25 (Area) and #26 (Station, using the kit PlatformPlan with the Diridon plan), each compared with its canvas board.
5. **Dev tiles on hosts without byte serving (#57).** The fallback degrades with a visible note, or loads the 0.36 MB fixture whole.
6. **Production tiles.** A manually dispatched workflow or script builds the z7–14 extract and uploads it to R2 with CORS and range headers; `PMTILES_URL` documented. If the bucket and secrets exist, run it and screenshot `/map` at an Area zoom on a preview deploy. If they don't, prove the script with a dry run and leave this issue open with the single remaining step.
7. **Specs.** Edit `docs/map.md` to match, fold in what is still true from `docs/handoff/map.md`, delete that handoff.

## Done when

- [ ] `apps/web/src/map/stubs` and the five stand-in data files are gone.
- [ ] #24, #25, #26 fixed, with a screenshot of each tier in both themes.
- [ ] MapLibre stays off every non-map route.
- [ ] `/map` loads without `PMTILES_URL` on a server that ignores `Range`.
- [ ] No credentials in the repo or the PR.
- [ ] `pnpm build && pnpm check && pnpm ds:build` green; Playwright and axe (WCAG 2.2 A/AA) clean on each tier at 390×844 and 1440×900 in both themes, run once at the end.
- [ ] `docs/handoff/map-whole.md` from the template.

Don't republish the Design System; WP6 does that. PR titled "map: kit components, real data, tiers, production tiles", closing #24 #25 #26 #57, and this issue if the upload ran (otherwise say in the PR what single step keeps it open).
