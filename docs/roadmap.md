# Roadmap — from `main` @ `52b0313` to the first release

Written 2026-11-10. This replaces the spawn order in `docs/threads.md` › Pass 3. The acceptance criteria there still hold; what changes is how the work is cut. Twelve remaining tasks and eight loose follow-up issues become **six work packages**, each one thread, one branch and one PR.

Each package has a brief in `docs/roadmap/` and an issue created from it (#67 to #72; the first issue in each row's "closes" column below). The old task issues #36–#40, #42, #44 and #46–#50 are closed as superseded. To hand a package off, start a boxes.dev thread with: `Do issue #<n>. Read CLAUDE.md first, then the issue; it is your whole brief.`

## Why the cut changed

What the PRs so far brought (lines added / removed, files):

| work | PRs | size | note |
| --- | --- | --- | --- |
| kit (one thread) | #1 #3 #5 #8 #12 #14 | 2,976 / 28 in six slices | stacked; the slices merged into each other's branches, not `main` |
| screens (one thread) | #2 #4 #6 #7 #9 #10 #11 | 2,406 / 53 in seven slices | stacked the same way; #10 and #11 were 92 and 71 lines |
| untangling the stacks | #16 | 4,295 / 8, 170 files | a PR that existed only to land the two stacks |
| live | #13 | 4,741 / 2 | one PR |
| map | #15 | 5,290 / 2 | one PR |
| data | #17 | 2,892 / 22 | one PR |
| Pass 3 so far | #56 #60 #61 #63 #66 | 303, 73, 278, 280/422, 1,373/452 | five threads; three under 310 lines |

Three things cost more than they needed to:

1. **Threads were cut by layer, not by feature.** Screens and map could not wait for the kit or the data package, so they built 35 stubs and their own fixtures. All of Phase 2 (six tasks) exists to remove them.
2. **Small tasks pay the full fixed cost.** Every thread reads the rules and four or five specs, installs, builds, runs the Playwright and axe matrix (two widths, two themes) and writes a handoff. #60 did that for 73 lines.
3. **Leftovers became issues.** Five Pass 3 PRs opened eight follow-up issues (#54 #55 #57 #58 #59 #62 #64 #65), most of them an hour's work inside paths the thread already owned.

## Sizing rules from here on

- **A package is a vertical slice.** It owns every layer it needs: screen, kit props, data query. A kit prop addition ships in the same PR, in its own commit, not a separate PR.
- **Aim for 1,000–2,500 changed lines** and one verification pass at the end. Commit per milestone so the PR reads in steps.
- **Finish your own leftovers.** Anything inside the paths you own that takes under about an hour is done in the PR. Open an issue only for work in another package's paths or work that needs the owner.
- **Never stack.** One branch from `main`, one PR to `main`.
- **Design System publishes happen once**, in WP6, not after each kit change.

The trade: a larger PR takes longer to review and a thread that goes wrong wastes more. The milestone commits and the acceptance checklist in each issue are there to keep review tractable.

## Step 0 — owner

Merge the five open PRs, in this order: #63, #66 (it will need a one-line rebase on `docs/data.md`), #61, #60, #56. Then answer the decisions below; D2 and D3 change what WP1 builds.

## Packages

| id | package | absorbs | closes | depends on | agent | est. size |
| --- | --- | --- | --- | --- | --- | --- |
| WP1 | [Screens, whole](roadmap/wp1-screens.md) | 2.2, 2.3, 2.4, kit prop gaps, part of 4.1 | #67 #62 #22 #23 #27 #29 | step 0; D2, D3 | Claude (canvas) | ~2,500 |
| WP2 | [Map, whole](roadmap/wp2-map.md) | 2.5, 3.4 | #68 #24 #25 #26 #57 | step 0; D4 for the upload | Claude (canvas) | ~2,000 |
| WP3 | [Ops and docs sweep](roadmap/wp3-ops.md) | loose issues, spec fold-back | #69 #54 #55 #58 #64 | step 0 | any, cheapest | ~400 |
| WP4 | [Live in the app, on Fly.io, and offline](roadmap/wp4-live.md) | 3.2, 4.4, Fly.io deploy, per-feed poll intervals | #70 #65 | WP1, WP2; a Fly.io account and `FLY_API_TOKEN` for the first deploy | any | ~2,200 |
| WP7 | [Motion grammar](roadmap/wp7-motion.md) | motion verbs, runtime, five moments | issue: to be opened by the owner | WP4 | any | ~1,500 |
| WP5 | [Budgets, performance, facts](roadmap/wp5-budgets.md) | rest of 4.1, 4.2, 4.5 | #71 | WP4; D4 | any | ~1,000 |
| WP6 | [Release check](roadmap/wp6-release.md) | 2.6, 4.3, Design System publish | #72 #59 #34 | WP5; D4 | Claude (Artifact tool) | docs + screenshots |

Sizes are estimates from the PRs above, not measurements.

## Order

```
step 0 ──┬── WP1 screens ──┐
         ├── WP2 map ──────┼── WP4 live + offline ── WP7 motion ── WP5 budgets ── WP6 release check
         └── WP3 ops ──────┘
```

WP1, WP2 and WP3 run at the same time; their paths don't overlap (each issue lists them). After that the work is serial, because WP4 and WP5 both own all of `apps/web`.

## Decisions

| id | decision | blocks | recommendation |
| --- | --- | --- | --- |
| D1 | Where `services/live` is hosted, and whether to ask 511 for more quota | production live data (WP4 ships against the replay either way) | **decided 2026-11-11:** Fly.io, one Machine in `sjc`; the 511 quota request is still to send |
| D2 | Script budget: every island page is 73.5–76 KB gzip against 70, and `react-dom` alone is 64 | WP5 | **decided 2026-11-10:** fine for now; stay on React, no page grows by more than 2 KB, WP5 revisits. 2026-11-13: WP7 Motion may grow a page by up to 3 KB so that all four motion rules and haptics ship; WP5 measures after it. |
| D3 | #62: how Plan, Now and Timetable cover every station pair and the weekend | WP1 | **decided 2026-11-11:** one static JSON file per origin station (31 files), fetched on demand and filtered by destination; weekend rows at build time |
| D4 | Cloudflare: account, two repo secrets, an R2 bucket, a Web Analytics token | previews, production tiles, Lighthouse CI, WP6 | do it before WP2 finishes |
| D5 | Adopt the sizing rules above (kit changes inside feature PRs, six packages instead of twenty tasks) | everything | **decided 2026-11-10:** adopted |

## Owner feedback, 2026-11-13: four more packages

From the owner's review of the running site. Each is one thread, one branch, one PR, under the sizing rules above.

| id | package | closes | paths it shares with another package | est. size |
| --- | --- | --- | --- | --- |
| WP8 | [Place search](roadmap/wp8-search.md): any place typed maps to its nearest stations | #88 | none | ~1,500 |
| WP9 | [Line at a glance and map chrome](roadmap/wp9-line.md): the glance redrawn with a key; the map's zoom switch at the bottom | #89 #83 | `PlanIsland.tsx` heading row (WP10); `LineStrip` alerts wiring (WP11) | ~1,500 |
| WP10 | [Plan detail](roadmap/wp10-plan.md): each train opens to its own stops, live status and alerts | #90 | `PlanIsland.tsx` (WP9 touches one row) | ~1,200 |
| WP11 | [Alerts, connected](roadmap/wp11-alerts.md): a line-wide alerts topic, the header count, notices on Station, Ride and Map | #91 | see WP9 | ~1,500 |
| WP12 | [Kit and docs leftovers](roadmap/wp12-kit-leftovers.md): the stale flag through SavedTrip, sourced kit samples, `docs/data.md` | #99 #85 #86 #96 | `SavedTripIsland.tsx` (#95) | ~300 |
| WP13 | [Place search, second pass](roadmap/wp13-search-2.md): PR #102's review fixes, offline places, BART and VTA stations | #106 #100 #101 | `PlanIsland.tsx` query effect (WP10) | ~1,500 |
| WP14 | [One fact once, and the brand in the app](roadmap/wp14-once.md): Now's repeats, filler cards, the footer, the logo in the header, icons and social image | #108 | starts after WP9; leaves Plan to WP10 and search to WP13 | ~1,200 |

The four can run at the same time: each issue lists its paths and names the one or two lines it shares. WP8 (#102) and WP12 (#104) are merged, as are WP5 (#97) and the layout-shift fix (#105). WP9, WP10, WP11 and WP13 can start now and run at the same time; each brief opens with where `main` is and names the lines it shares. WP11 also carries #94 and #103. Sizes are estimates.

Owner step for WP11: set the repository variable `PUBLIC_LIVE_URL` to `https://caltrip-live.fly.dev` and re-run `deploy` on `main`. Until then production has no live layer and `/alerts/` says so.

## After the first release

Unchanged from `docs/threads.md` › Phase 5. Don't build any of it without the owner.
