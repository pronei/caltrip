# WP3 Ops and docs sweep: CI on refresh PRs, Pages headers, Go on the devbox, spec fold-back

Labels: `pass-3`, `infra`, `documentation`. Branch: `thread/ops-sweep` from `main`. Agent: any; use the cheapest.

Five small leftovers in one thread instead of five. Read `CLAUDE.md` (or `AGENTS.md`), `docs/roadmap.md` › Sizing rules, and issues #54, #55, #58, #64.

**Depends on:** #56, #61 and #66 merged.

## You own

- `.github/workflows/ci.yml`, `.github/workflows/gtfs-refresh.yml`
- `apps/web/public/_headers`
- `packages/data/README.md`, `services/live/README.md`
- `docs/live-service.md`, `docs/handoff/{kit,live,data}.md`, `docs/README.md`, `docs/threads.md`

`docs/kit.md` belongs to WP1 while it runs. Put the kit fold-back in a section of your handoff titled "For docs/kit.md" and WP1 or WP6 will move it.

## Work

1. **#54** CI runs on the pull requests the GTFS refresh workflow opens.
2. **#55** `packages/data/README.md` covers the weekly refresh and `gtfs-summary.mjs`.
3. **#58** `apps/web/public/_headers`: immutable `/_astro/*`, `no-cache` for `sw.js`. Check the built `dist/` carries it.
4. **#64** Go for `pnpm live:dev`: a documented startup step that installs the toolchain `services/live/go.mod` names when `go` is missing, and a clear message from `live:dev` when it still is. Say in the PR what the owner must change in the boxes.dev Template.
5. **Pass 1 handoffs.** `docs/handoff/{kit,live,data}.md` say to move what is still true into the specs and delete the file. Do that for `live` and `data` (into `docs/live-service.md` and the data README). For `kit`, list the spec deviations (Skeleton bones, boarding tint, meridiem size, ScaleBar colour, Toggle off track, the `close` icon, scoped Escape) in your handoff for `docs/kit.md`. Correct the stale "Not published yet" line: #34 records the Design System as published.
6. **Pointers.** `docs/README.md` and the top of `docs/threads.md` point at `docs/roadmap.md` as the current plan.

## Done when

- [ ] `actionlint` passes on both workflows.
- [ ] `pnpm build && pnpm check` green.
- [ ] `docs/handoff/ops-sweep.md` from the template, with a list of remote branches that are safe to delete (merged, or part of the Pass 1 stacks) for the owner.

PR titled "ops: CI on refresh PRs, Pages headers, Go on the devbox, spec fold-back", closing this issue and #54 #55 #58 #64.
