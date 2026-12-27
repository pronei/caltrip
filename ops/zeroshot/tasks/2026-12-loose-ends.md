> A past task, kept as it was run. The briefs, notes and handoffs it names are deleted; read them in git at `7fd459f` (`git show 7fd459f:<path>`). The map's specs are now in `docs/map/`.

Close three small open issues in pronei/caltrip and do a bounded round of housekeeping, as one pull request to `main`.

Read `CLAUDE.md` first (Component rules, Data honesty, Runtime and commands), then each issue in full; the issue is the brief for its part. Use `gh issue view <n> --repo pronei/caltrip`, or, if `gh` has no login here, `curl -s https://api.github.com/repos/pronei/caltrip/issues/<n>` (the repository is public). This run ends in one pull request, so the "one PR per package" line in `CLAUDE.md` does not apply to it. Delivery owns the branch and the pull request, and the owner merges: do not push, open or merge a pull request, comment on issues or close them yourself. Everything else in `CLAUDE.md` holds.

## Part 1: the issues, in this order, one or more commits each

1. **#263, `/map/` first script over 70 KB in the deployed build.** Both halves. The check: make `pnpm check` (or the CI `build` job in `.github/workflows/ci.yml`) measure a build made with `PUBLIC_LIVE_URL` set (`http://live.test`, as the `e2e` job does), so the live build's size is what `scripts/script-size.mjs --max 70` sees. The map: bring `/map/` back under 71,680 bytes gzip in that build, by moving work out of the first script or removing dead weight in `apps/web/src/baymap`, `apps/web/src/map` and `apps/web/src/islands/BayMap.tsx`. Do not raise the budget and do not change what the map does. Give the before and after table from `pnpm --filter @caltrip/web size --json`, both builds.
2. **#241, kit: Sheet and SystemCard loose ends.** All seven boxes. Kit only (`packages/ui`), each change in its own commit with the component's `README.md` and `preview.html` updated. React 18 and 19 compatible. Where the issue offers "fix it, or say so in the README", fix it if the fix is small and tested, otherwise document it.
3. **#239, map pane: focus and motion loose ends.** All seven boxes. The sheet's move to full is a kit change in its own commit, with a reduced-motion twin. For the Firefox and Safari box, add WebKit and Firefox projects for the focus cases in `apps/web/e2e/map-pane.spec.ts` only if they install and pass in this environment; otherwise leave the config alone and say what you checked and why not. Update `docs/map.md` where behaviour changes.

For a box you cannot finish (it needs a device, a browser you do not have, or an answer from the owner), leave it, and say which and why. Do not guess at a design answer.

## Part 2: housekeeping, at most six items

Look for refactors, performance wins and subtle bugs in `apps/web/src`, `packages/ui/src`, `packages/data/src` and `services/live`. An item qualifies only if all of these hold:

- You can show it. A bug has a failing test first, then the fix. A performance win has a measurement before and after (bytes from `size --json`, a benchmark, or a count of work done). A refactor removes real duplication or dead code and changes no behaviour, with the existing tests passing unchanged.
- It is small: under about 150 changed lines, one commit, readable on its own.
- It changes nothing a rider sees or hears: no copy, layout, colour, motion or timing changes, and no change to which data is shown or how it is labelled.

Good places to look: timers, listeners and observers that outlive their component; effects with missing or over-wide dependencies; work repeated on every live update or every frame on the map (`apps/web/src/baymap/controller.ts`, `apps/web/src/islands/BayMap.tsx`); modules imported eagerly that only one late path needs; duplicated helpers across islands; unchecked errors, goroutine or ticker leaks and unbounded maps in `services/live`; time handling around midnight, service days and daylight-saving changes in `packages/data/src`.

Stop at six. List anything else you found, with file and line, under "Found, not done" in the handoff; do not fix it.

## Leave alone

- The files open in PR #264 (first paint) and PR #265 (CI flakes): `apps/web/astro.config.mjs`, `apps/web/kit-imports.mjs`, `apps/web/src/components/AlertsCount.astro`, `SiteHeader.astro`, `StationBar.tsx` and its CSS, `apps/web/src/islands/PlanCardIsland.*`, `SavedTripIsland.tsx`, `StationFields.*`, `apps/web/src/layouts/Base.astro`, `apps/web/src/pages/index.astro`, `pages/ride/[train].astro`, `pages/stations/[id].astro`, `apps/web/e2e/map-trains.spec.ts`, `apps/web/e2e/station-picker.spec.ts`, `apps/web/scripts/qa-browser.mjs`. Issues #221, #226, #250, #256 and #136 belong to those PRs.
- Issues #243 and #236 (they wait on the owner), #235, #247, #232 and #72 (packages of their own).
- `packages/ui/src/tokens/tokens.css` and `packages/data/generated/**` are generated: change their sources, never the output, and do not refresh the schedule. Do not run the 511 data scripts, `pnpm live:dev` with a key, or `/design-sync`; do not republish the Design System.
- No new dependencies, no dependency or Node bumps, no changes to deploy workflows, secrets or variables.
- Never commit `dist/`, `.astro/`, `node_modules/` or screenshots outside `docs/handoff/`.

## Verify, once, at the end

`pnpm build && pnpm check`, `pnpm ds:build`, `pnpm e2e`, `pnpm build && pnpm qa:browser` (add `--routes /map/` if it is not in its list), and `pnpm live:test` if `services/live` changed. If Playwright's Chromium is missing: `pnpm --filter @caltrip/web exec playwright install chromium`. All green, or say exactly which command failed, its output, and whether `main` fails the same way. Do not weaken, skip or delete a test to get there.

## Write down

`docs/handoff/loose-ends-2026-12.md` from `docs/handoff/TEMPLATE.md`: per issue, each box and what was done or why not; the size table for #263; each housekeeping item with its evidence; "Found, not done"; what could not be checked here (the Cloudflare Pages preview, Lighthouse, iOS Safari). Edit the specs in `docs/` to match what changed.

The pull request title is "loose ends: the map's script budget, Sheet and SystemCard, the map pane, and housekeeping". Its description follows `.github/pull_request_template.md` and lists, per issue, the boxes done and the boxes left, so the owner can see which of #263, #241 and #239 are fully done.
