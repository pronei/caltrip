# Handoff — `ops-sweep` thread (WP3, #69)

Written by the thread in its final PR. Scan-able, specific, with file paths. Delete at the end of the pass once the specs carry what is still true.

## Shipped

- **CI on the GTFS refresh PRs (#54).** After it pushes `data/gtfs-refresh` and opens or updates the PR, `.github/workflows/gtfs-refresh.yml` runs `gh workflow run ci.yml --ref data/gtfs-refresh`. `.github/workflows/ci.yml` gained `workflow_dispatch`, and the refresh workflow gained `actions: write`. Events made with `GITHUB_TOKEN` don't start `pull_request` runs, but `workflow_dispatch` is exempt, and the dispatched run's checks attach to the branch's head commit, which is the PR's head. The fix needs no secret, GitHub App or PAT. The refresh PR body now says CI was started and how to start it by hand.
- **Data README (#55).** `packages/data/README.md` › Regenerating the schedule covers the weekly refresh: when it runs, the draft-on-failure behaviour, no PR when nothing changed, and not pushing to the branch. It also covers `scripts/gtfs-summary.mjs`: what it prints, that it ignores `feed.fetchedAt`, its `$GITHUB_OUTPUT` keys, and a local before/after recipe. A new section, "Not in the schedule yet", carries what was still true in the Pass 1 data handoff: connecting operators (`CR`, not `SC`, for Highway 17), empty `facilities`, no tracks, and the "59 min" Express claim against the GTFS's 60.
- **Pages headers (#58).** `apps/web/public/_headers` marks `/_astro/*` `public, max-age=31536000, immutable`, `/map/fonts/*` one week, and `/sw.js` `no-cache`. Astro copies it to `apps/web/dist/_headers` unchanged. `wrangler pages dev apps/web/dist` (wrangler 4.156.0, as `deploy.yml` pins) served exactly those headers, and `/timetable/` kept Pages' default `max-age=0, must-revalidate`. This matches `public/sw.js`: it serves `/_astro/*` cache-first, and with `sw.js` revalidated a new worker is picked up on the next visit.
- **Go on the devbox (#64 follow-up).** `services/live/README.md` no longer tells devbox users to install Go by hand. The Template's maintenance script installs the toolchain `go.mod` names. Off the devbox, any Go from 1.21 up fetches the pinned toolchain.
- **Pass 1 handoffs.** `docs/live-service.md` now matches what was built. It covers the quota guard (180 s polls at 60 requests an hour, with `stale` honestly set for part of each cycle), replay labelled `illustrative` with `source: "replay"`, delays compared like with like, no `track`, the `/now/*` routes, `internal/server`, the schedule contract and the CI checks. `docs/handoff/live.md` and `docs/handoff/data.md` are deleted. In `docs/handoff/kit.md`, the "Not published yet" line now says the Design System is published, per #34. The kit spec deviations are below.
- **Pointers.** `docs/README.md` opens with the roadmap as the current plan and lists `handoff/`. The top of `docs/threads.md` already pointed at the roadmap. It now also says the two handoffs were folded in. Its "Needs the owner" list marks hosting as decided (D1). The 511 quota line no longer points at a deleted file.

## For docs/kit.md

`docs/kit.md` belongs to WP1 while it runs, so these wait for WP1 or WP6 to move them. Each item gives the spec line, what the kit does, and why. All seven were re-checked against `packages/ui/src/components/**` on 2026-11-12.

1. **Skeleton bones** (kit.md › Skeleton: "reduced motion: static `surface-2`"; the Pass 1 spec said `hairline` → `surface-2`). Bones are `color-mix(in srgb, var(--ct-ink) 8%, transparent)`, sweeping to 3%, and stay static at 8% under reduced motion. `surface-2` is almost invisible on `canvas`. This is still tokens only (`Skeleton.module.css`).
2. **Boarding tint** (kit.md › DepartureRow: "row tinted `#FFF1F1` light / `signal` at 12% dark"). The tint is `color-mix(in srgb, var(--ct-signal) 10%, var(--ct-surface))` in both themes, and 14% on hover for linked rows. This avoids a raw hex (`DepartureRow.module.css`).
3. **Meridiem size** (kit.md › TimeDisplay: "the meridiem is `font-size:14px;font-weight:600;margin-left:3px`"). That holds for `hero`. In `md` the meridiem is 12px with a 2px margin, so it stays smaller than the 16px time (`TimeDisplay.module.css`).
4. **ScaleBar colour** (kit.md › ScaleBar: "label in 10px `ink-3`"). The line and label are `ink-2`, because `ink-3` is 4.4:1 over light `water`, below 4.5:1 (`ScaleBar.module.css`).
5. **Toggle off track** (kit.md › Toggle: "44×26 track, `signal` when on"; off isn't specified). The off track is `ink-3`. `border` was 1.4:1 against the surface, below 3:1 for non-text contrast, and almost invisible in dark. When on, the knob also shows a tick, so the state doesn't rest on red alone (`Toggle.module.css`).
6. **The `close` icon** (kit.md › Icon: the list of 20 has no X). `close` is a 21st icon, used by the clear and dismiss buttons in Search, Sheet and Toast (`Icon.tsx`).
7. **Scoped Escape** (kit.md › Sheet: "Escape closes"). Escape closes a sheet only while focus is inside it. A modal sheet traps focus, so in practice nothing changes there, and one Escape can't close several sheets at once (`Sheet.tsx`).

Three more spec gaps from the same handoff, worth a line each:

- **`on-signal` token.** Text on a `signal` fill uses `on-signal` (white in light, near-black in dark). `#fff` on the dark-theme red is about 3:1. Button, ServiceBadge, TrainChip, the TabBar badge and PlatformPlan's train pills use it.
- **AlertCard severity word.** kit.md › AlertCard gives only the coloured mark. The card also writes "Minor delay", "Major disruption", "Planned change" or "Information" beside it, so colour never stands alone. StatusStrip's square is `aria-hidden` and its headline carries the words ("Your route: 1 minor delay").
- **Theme scoping.** Dark tokens apply to any `[data-theme="dark"]` subtree as well as `:root` (`packages/ui/scripts/build-tokens.mjs`). The dark preview mounts depend on it.

## Remote branches safe to delete

Checked on 2026-11-12 after `git fetch --prune`. Every branch below has its PR merged. Each is either an ancestor of `origin/main`, or a Pass 1 stack branch whose PR merged into the branch below it in the stack, with every commit in `main` by patch id (`git cherry origin/main <branch>` prints no `+`). `thread/kit` had no PR of its own; it is an ancestor of `main`. No remote branch has an open PR.

| branch | PR | how it reached main |
| --- | --- | --- |
| `docs/agent-rules` | #75 | merged |
| `docs/agents-serve-main` | #30 | merged |
| `docs/next-phases` | #52 | merged |
| `docs/pass-2` | #20 | merged |
| `docs/roadmap` | #73 | merged |
| `ds/cover` | #19 | merged |
| `fix/ds-preview-tokens` | #74 | merged |
| `fix/fonts` | #53 | merged |
| `fix/now-hero-title-time` | #31 | merged |
| `fix/pacific-clock` | #18 | merged |
| `stitch/merge-stacks` | #16 | merged |
| `thread/data` | #17 | merged |
| `thread/data-unify` | #63 | merged |
| `thread/deploy` | #61 | merged |
| `thread/ds-producer` | #60 | merged |
| `thread/gtfs-refresh` | #56 | merged |
| `thread/kit` | — | ancestor of main (the whole Pass 1 kit stack) |
| `thread/kit-foundations` | #1 | Pass 1 stack, by patch id |
| `thread/kit-trains-and-time` | #3 | Pass 1 stack, by patch id |
| `thread/kit-content` | #5 | Pass 1 stack, by patch id |
| `thread/kit-navigation-and-controls` | #8 | Pass 1 stack, by patch id |
| `thread/kit-overlays-and-feedback` | #12 | Pass 1 stack, by patch id |
| `thread/kit-map` | #14 | merged |
| `thread/live` | #13 | merged |
| `thread/live-wire` | #66 | merged |
| `thread/map` | #15 | merged |
| `thread/screens` | #2 | Pass 1 stack, by patch id |
| `thread/screens-plan` | #4 | Pass 1 stack, by patch id |
| `thread/screens-ride` | #6 | Pass 1 stack, by patch id |
| `thread/screens-station` | #7 | Pass 1 stack, by patch id |
| `thread/screens-timetable` | #9 | Pass 1 stack, by patch id |
| `thread/screens-alerts` | #10 | Pass 1 stack, by patch id |
| `thread/screens-desktop` | #11 | merged |

To delete them all at once, from a clone:

```sh
git push origin --delete docs/agent-rules docs/agents-serve-main docs/next-phases docs/pass-2 docs/roadmap ds/cover \
  fix/ds-preview-tokens fix/fonts fix/now-hero-title-time fix/pacific-clock stitch/merge-stacks \
  thread/data thread/data-unify thread/deploy thread/ds-producer thread/gtfs-refresh \
  thread/kit thread/kit-foundations thread/kit-trains-and-time thread/kit-content thread/kit-navigation-and-controls \
  thread/kit-overlays-and-feedback thread/kit-map thread/live thread/live-wire thread/map \
  thread/screens thread/screens-plan thread/screens-ride thread/screens-station thread/screens-timetable \
  thread/screens-alerts thread/screens-desktop
```

Keep `main`, `thread/ops-sweep` until this PR merges, any branch a running package pushes after this list was made (WP1, WP2), and `data/gtfs-refresh` whenever it exists, because the refresh workflow owns it.

## Stubbed or deferred

- **CI dispatch is unproven until a real refresh.** GitHub dispatches only workflows whose `workflow_dispatch` trigger is on the default branch, so it can't run from this branch. After merge, the next refresh that changes the schedule (or a manual run of `gtfs-refresh`) is the test. Check that the `ci` checks appear on the refresh PR. If they don't show there but do on the commit, the fallback is the one #54 named: a GitHub App token for checkout, push and `gh`. That needs the owner.

## Deviations from the spec

- **#54's options.** The issue offered a GitHub App or PAT secret, or closing and reopening the PR by hand. Dispatching `ci.yml` is a third option. It needs no new secret, and the owner keeps the App route if it falls short.
- **The issue title and #64.** The brief's PR title says "Go on the devbox", but #64 was done outside this package. This PR only fixes the README and doesn't close #64, which is already closed.

## Known bugs and rough edges

- None found in these paths.

## Noticed outside scope

- **`deploy.yml` on refresh PRs** (lane D). The refresh PR gets no Pages preview either, for the same `GITHUB_TOKEN` reason. Don't dispatch `deploy.yml` for it as it stands: a `workflow_dispatch` run counts as `environment=production` in its gate, so it would read the production `PMTILES_URL`. A refresh only changes `generated/caltrain.json`, so a preview matters less there. The deploy owner can decide.
- **`docs/handoff/README.md`** still says five Pass 1 files exist. It isn't in this package's paths. WP6, or whoever next edits handoffs, should change it to `kit`, `screens` and `map`.
- **`docs/roadmap/wp3-ops.md`** still lists #64 as work for this package. The issue (#69) supersedes it.
- **`docs/kit.md`**: the list above.
