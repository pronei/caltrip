# Parallel threads on boxes.dev

**The current plan is [`docs/roadmap.md`](roadmap.md)** (issues #67 to #72, tracked in #34). It replaces this file's Pass 3 task split, spawn order and "Every task" rules; where they disagree, the roadmap wins. Pass 3's acceptance lists below still apply where a package brief says so. Pass 1 is merged and kept for reference.

The Pass 1 handoffs `docs/handoff/live.md` and `docs/handoff/data.md` have been folded into `docs/live-service.md` and `packages/data/README.md` and deleted (WP3, #69). Older prompts below that cite them should read those two files instead.

## Pass 1

Five threads, each on its own devbox and branch. `kit` goes first and is the only one allowed to touch `packages/ui` until its first PR merges; the others start at the same time against the three existing components and the specs, and rebase onto `main` when the kit lands.

| thread | branch | reads | produces | depends on |
| --- | --- | --- | --- | --- |
| kit | `thread/kit` | `docs/kit.md` | all components in `packages/ui`, `pnpm ds:build` output, the first `/design-sync` publish | — |
| data | `thread/data` | `docs/data.md` | `packages/data` with types, GTFS loader, fixtures, tests | — |
| screens | `thread/screens` | `docs/screens.md` | Astro routes, layouts, islands wired to `@caltrip/data` fixtures | kit (components), data (types) |
| map | `thread/map` | `docs/map.md` | tile pipeline, style, `/map` routes with the three tiers | kit (markers, sheet), data (stations, shapes) |
| live | `thread/live` | `docs/live-service.md` | Go service with SSE, Dockerfile, tests | data (generated schedule JSON) |

Merge order: kit → data → screens / map / live in any order. Rebase, don't merge `main` into a thread branch.

## Starting a thread

In the desktop app or with `dvb claude`, start a new thread on the project and paste the prompt for that thread. Each prompt is self-contained; the devbox already has the repo, Node 26, pnpm and the plugins from the Template.

### Prompt — kit (start this one first)

```
Read CLAUDE.md, then docs/kit.md. You are the `kit` thread: create branch thread/kit from main.

Build every component in docs/kit.md that does not exist yet, in the order the document lists them, one commit per group (Foundations, Trains and time, Content, Navigation and controls, Overlays and feedback, Map). Copy the shape of Button, ServiceBadge and TrainChip exactly: Name.tsx, Name.module.css, README.md whose first sentence is the summary, preview.html starting with the @dsCard marker and showing every variant plus a dark-theme mount, and an export in src/index.ts. Tokens only, no raw hex. React 18 and 19 compatible. Real elements, visible focus, 44px targets.

After each group: pnpm build && pnpm check && pnpm ds:build must pass; open the preview of each new component with Playwright at 390 wide in both themes, screenshot it, and run an axe scan with @axe-core/playwright; fix what fails before the commit. Push the branch after each group and open one PR titled "kit: <group>" per group so I can review as you go.

When all groups are in and the final PR is up, run /design-sync against tools/design-system/dist/ds (the index already says "editing": "code"; keep it) to publish the system as "Caltrip", and paste the Design System artifact's URL in the PR description. Don't touch apps/web except to keep it building.
```

### Prompt — data

```
Read CLAUDE.md, then docs/data.md. You are the `data` thread: branch thread/data from main.

Create packages/data (@caltrip/data, TypeScript, no React, vitest). Implement the types, the GTFS parser and query functions, the fixture scenario typed exactly as docs/data.md states (every value carrying its provenance), and the 511 client with a fixture-replay mode for dev. The GTFS script needs TRANSIT_511_API_KEY from apps/web/.env; if the key is absent, build everything against the fixtures and leave generated/caltrain.json for a run with the key, saying so in the PR. Tests: departures(SF, Palo Alto, 2026-10-22T17:57-07:00) returns 526, 154, 428 first, in that order, with the fixture provenance. Wire @caltrip/web to import from @caltrip/data without changing its UI. pnpm build && pnpm check green; PR titled "data: types, GTFS, fixtures".
```

### Prompt — screens

```
Read CLAUDE.md, docs/screens.md and docs/kit.md. You are the `screens` thread: branch thread/screens from main.

Build the Astro routes in docs/screens.md as HTML-first pages that render completely from @caltrip/data fixtures with JavaScript off, then hydrate islands (client:visible except the Now hero). Use only components from @caltrip/ui; where a component is not merged yet, stub it with a local placeholder named <Name>Stub in apps/web/src/stubs and list each stub in the PR so it can be swapped. View Transitions between pages, TabBar everywhere, dark theme from the system setting, the route mark as the only ornament. Budgets: under 70 KB of script per page, LCP element is HTML. Verify every route with Playwright at 390×844 and 1440 in both themes, keyboard-only through each page, axe clean (@axe-core/playwright). One PR per screen, titled "screens: <name>", Now first.
```

### Prompt — map

```
Read CLAUDE.md, docs/map.md and docs/kit.md (Map section). You are the `map` thread: branch thread/map from main.

Build tools/map (tile extract and glyph scripts), the dev PMTiles fixture (≤ 2 MB, committed), the MapLibre style generated from tokens, and the /map routes with the three snapped tiers, the SegmentedControl, Compass, ScaleBar and Sheet. Vehicle positions come from @caltrip/data's fixture replay; markers never cover the line (collision pass with leader lines). Attribution always visible. Verify with Playwright screenshots of each tier at 390×844 and 1440; keep MapLibre off every non-map route. PR titled "map: three tiers".
```

### Prompt — live

```
Read CLAUDE.md and docs/live-service.md. You are the `live` thread: branch thread/live from main.

Write services/live in Go 1.25: 511 GTFS-RT polling with validation and stale marking, join to the schedule JSON from packages/data, diffing, SSE with resume, /now and /healthz, OpenTelemetry traces, -race tests against recorded fixtures in testdata/. Without TRANSIT_511_API_KEY the service replays testdata on a timer so the web app can be developed against it. Dockerfile with a distroless image. PR titled "live: ingest and SSE".
```

## Before a thread's final push

Write `docs/handoff/<thread>.md` from `docs/handoff/TEMPLATE.md` and commit it in the final PR: shipped, stubbed, deviations (with the spec edited to match), known bugs as issues, things noticed outside scope. The next pass reads every handoff first.

**Stacked PRs**: if a thread opens one PR per group, every PR targets `main`, not the previous group's branch — stacking onto a thread branch leaves the later groups unmerged when the first PR lands and the branches are deleted.

## When a PR is ready

Review happens in the PR. The canvas (Claude Design) is updated from the published Design System, not the other way round: once `kit` publishes, the Design canvas installs the system and its screens mount `window.Caltrain.*`.

---

# Pass 3 — stitch, live, deploy, refine

Planned in #34 from `main` @ `64205f3` (Oct 28, 2026). Pass 2 (stitch, a11y-dark, live-wire, deploy) never started; its prompts are folded into the tasks below. a11y-dark is done: the kit's `on-signal` token fixed dark-theme contrast (#28).

Verified at planning time: `pnpm build && pnpm check` green (37 data tests, 31 web tests, 0 type errors); 26 stubs in `apps/web/src/stubs` and 9 in `apps/web/src/map/stubs`; 20 files in `apps/web/src` import a hand-written fixture; no last/first-train query, no `live:dev` script, no deploy workflow; the live Dockerfile's `SCHEDULE` still defaults to testdata.

## Every task

- One task, one devbox thread, one branch from `main`. PRs target `main` and are never stacked; when a task has two PRs on the same paths, start the second branch from `main` after the first merges. The owner merges; agents never do.
- Stay inside the paths you own. Two threads never edit the same paths at the same time. Need something elsewhere? Open an issue with the owning lane's label.
- `pnpm build && pnpm check` green. For UI: Playwright screenshots and axe (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, under the real web fonts.
- Final PR: `docs/handoff/<task>.md` from `docs/handoff/TEMPLATE.md`; issues for anything left over; `Closes #<task issue>`.
- Kit changes ship in their own PR labelled `kit`. Republishing the Design System and installing it on the canvas need a Claude session (Artifact tool); a Gemini session builds `tools/design-system/dist/ds` and says in the PR that a Claude session must publish.
- Data honesty: schedule from GTFS, live from 511, illustrative values labelled. Never invent timetable data.

## Lanes

| lane | owns | tasks |
| --- | --- | --- |
| A | `apps/web/**` except the map paths (lane B), `astro.config.mjs` and `wrangler.*` (lane D); in Phase 2 also `packages/data/src/{gtfs,fixtures}/**`, `packages/data/src/{index,types,time}.ts` | 2.1 → 2.2 → 2.3 → 2.4, then 3.2 (with B) → 4.1 / 4.4 → 4.5 |
| B | `apps/web/src/map/**`, `apps/web/src/pages/map/**`, the LiveMap island, `tools/map/**`, kit `PlatformPlan` | 2.5 |
| C | `packages/data/src/live/**` and its tests, `packages/data/package.json` exports, `services/live/**`, root `package.json` scripts | 3.1 |
| D | `.github/workflows/{deploy,tiles,lighthouse}.yml`, `apps/web/astro.config.mjs`, `apps/web/wrangler.*`, `docs/adr/**` | 3.3 → 3.4, 4.2 |
| E | `tools/design-system/**` | 4.6 |
| F | `.github/workflows/gtfs-refresh.yml`, `packages/data/scripts/**`, `packages/data/generated/**` | 3.5 |

## Spawn order

- **Now (this thread):** #32 fonts (fix/fonts)
- **Wave 1: start now:** 3.1 (#41); 3.3 (#43); 3.5 (#45); 4.6 (#51)
- **Wave 1b: once #32 merges:** 2.1 (#35) → 2.2 (#36) (one thread); 2.5 (#39)
- **Wave 2:** 2.3 (#37) (after 2.2); 3.4 (#44) (after 3.3, 2.5 and the R2 bucket)
- **Wave 3:** 2.4 (#38) (after 2.3)
- **Wave 4:** 2.6 (#40) (after 2.4 and 2.5); 3.2 (#42) (after 2.4, 2.5, 3.1)
- **Wave 5:** 4.1 (#46) and 4.4 (#49) (after 3.2; 4.1 also after 3.3); 4.3 (#48) (Claude, after 2.6 and 3.3)
- **Wave 6:** 4.2 (#47) and 4.5 (#50) (after 4.1)

Phase 2 (#32 fonts, then the tasks below) is done when 2.6 reports no stubs, no local fixtures, all deviation issues closed, axe clean in both themes and screenshots of every route. Phase 3 is done with a preview URL on every PR, production showing live data with honest stale labels, and no illustrative value where a real feed exists.

## Phase 2 — stitch, one coherent app

**2.0 Fonts (#32)** is fixed by the planning thread in `fix/fonts`: one family name everywhere ("Archivo", "Overpass Mono"), re-checked under the real faces.

### 2.1 Data unification: every screen reads @caltrip/data

- **Branch:** `thread/data-unify`  ·  **Lane:** A  ·  **Agent:** Claude Code or Gemini
- **Issue:** #35
- **Owns:** apps/web/** except the map paths (lane B) and apps/web/astro.config.mjs, apps/web/wrangler.* (lane D); packages/data/src/{gtfs,fixtures}/**, packages/data/src/{index,types,time}.ts and their tests (lane A owns these for the whole of Phase 2)
- **Depends on:** #32 merged (fonts)
- **Absorbs:** #33
- **Acceptance:**
  - Nothing in apps/web imports apps/web/src/data; the folder is deleted.
  - Stations, zones, fares, departures, stopsBetween, positions, alerts and connections come through @caltrip/data queries or its fixture scenario, not literals.
  - A test asserts every station page's zone equals the GTFS zone for all 31 stations (#33); no file in apps/web/src hand-codes a zone or a fare.
  - timeZone="America/Los_Angeles" is passed wherever a component takes `now`.
  - Built HTML matches main's except for the corrected zones (diff dist/ before and after, and list each difference in the PR).
  - Islands don't bundle the schedule JSON: per-page script stays at or below main's.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/data.md, docs/screens.md, docs/handoff/data.md, docs/handoff/screens.md and issue #33. You are task 2.1 (data-unify), lane A: create branch thread/data-unify from main.

Move every screen in apps/web (not the map: apps/web/src/map/** and apps/web/src/pages/map/** belong to lane B) off the hand-written fixture in apps/web/src/data onto @caltrip/data: the schedule queries (createSchedule over generated/caltrain.json, evaluated at build time in Astro frontmatter) for stations, zones, fares, departures and stops, and @caltrip/data/fixtures for the illustrative real-time layer (delays, tracks, alerts, connection times), keeping its provenance labels. Pass timeZone="America/Los_Angeles" wherever a component takes `now`. Delete apps/web/src/data when nothing imports it. If a query is missing, add it in packages/data/src/gtfs with a test (lane A owns that folder during Phase 2; packages/data/src/live is lane C's). Add the 31-station zone test from #33. Diff the built HTML against main's and explain every difference in the PR; only the four zones in #33 should change. Keep the schedule JSON out of island bundles.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/data-unify.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "stitch: data unification", closing #33 and #35.
```

### 2.2 Stub swap: screens use kit components, delete apps/web/src/stubs

- **Branch:** `thread/stub-swap`  ·  **Lane:** A  ·  **Agent:** Claude Code or Gemini
- **Issue:** #36
- **Owns:** Same as 2.1 (lane A), plus packages/ui/src/components/** except PlatformPlan, only for prop additions the swap needs, in a separate PR labelled kit
- **Depends on:** 2.1 merged (same thread: start this branch from main after 2.1 merges)
- **Acceptance:**
  - apps/web/src/stubs is deleted; every import is from @caltrip/ui.
  - The TabBar badge uses the kit's tokens (no hard-coded white on red) and /map is a TabBar destination.
  - Any kit prop addition ships in its own PR labelled kit, with pnpm ds:build output and a note that a Claude session must republish the Design System.
  - Per-page script measured gzip and recorded in the handoff; no page grows by more than 2 KB against main.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/kit.md, docs/screens.md, apps/web/src/stubs/README.md and docs/handoff/{kit,screens}.md. You are task 2.2 (stub-swap), lane A, the second PR of the thread that did 2.1: create branch thread/stub-swap from main after 2.1 has merged.

Replace each of the 26 stubs in apps/web/src/stubs with the kit component from @caltrip/ui and delete the folder. Where a stub's props differ from the kit's, adapt the call site; if the kit is genuinely missing something, add it in packages/ui in a separate PR labelled kit (same component rules, preview.html updated, pnpm ds:build green) and say in it that a Claude session must republish the Design System. Don't touch PlatformPlan (lane B) or tokens beyond what a swap needs. Make /map a TabBar destination. Measure per-page script (gzip) before and after.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/stub-swap.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "stitch: stub swap", closing #36.
```

### 2.3 Screen deviations: #22 #23 #27 #29 against the canvas

- **Branch:** `thread/screen-deviations`  ·  **Lane:** A  ·  **Agent:** Claude Code (needs the Artifact tool or the canvas)
- **Issue:** #37
- **Owns:** Same as 2.1 (lane A)
- **Depends on:** 2.2 merged
- **Absorbs:** #22, #23, #27, #29
- **Acceptance:**
  - #22, #23, #27 and #29 are each fixed and closed by this PR, with before/after screenshots.
  - Each fix is checked against its canvas board (a Claude session can open the canvas; a Gemini session works from the issue's description and says so).
  - axe clean at 390 and 1440 in both themes on /timetable, /stations/*, /ride/* and /.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/screens.md and issues #22, #23, #27 and #29. You are task 2.3 (screen-deviations), lane A: create branch thread/screen-deviations from main.

Fix the four deviations: #22 Timetable (title, track pills, chip underlines, header actions), #23 Station (one 'Also' line for minor connections, construction note moved up), #27 Ride (hide the replay dev control from riders), #29 TabBar (safe-area bottom padding so the footer isn't hidden). If you are a Claude session, compare each with its board on the canvas (https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X, the owner's account); otherwise work from the issue text and say so in the PR. Before/after screenshots per issue in the PR.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/screen-deviations.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "stitch: screen deviations", closing #22 #23 #27 #29 and #37.
```

### 2.4 Late-night takeover: last/first-train queries and the Now hero

- **Branch:** `thread/late-night`  ·  **Lane:** A  ·  **Agent:** Claude Code or Gemini
- **Issue:** #38
- **Owns:** Same as 2.1 (lane A)
- **Depends on:** 2.3 merged
- **Acceptance:**
  - @caltrip/data gains lastDeparture(from, to, at) and firstDeparture(from, to, at) (names may differ; document them in docs/data.md), tested across midnight, weekends, holidays and DST against the generated GTFS.
  - The Now hero follows docs/screens.md › Late night: the last train takes over when it's close; after it has gone the hero says when service resumes, with schedule provenance.
  - Rendered from the schedule at build time with a small island for the clock; works with JS off (shows the static state and says so).
  - Screenshots at 23:30, 00:45 and 04:30 PT (time injected, not the wall clock).

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/screens.md › Late night and docs/data.md. You are task 2.4 (late-night), lane A: create branch thread/late-night from main.

Add last/first-departure queries to packages/data/src/gtfs (service day in the agency time zone, after-midnight trains, holiday calendars; tests against generated/caltrain.json). Then build the Now screen's late-night takeover: when the last train for the saved pair is close it takes over the hero; after it has gone the hero says when service resumes. Every time is from the schedule and labelled so. Make the moment injectable (query param or prop in dev) so you can screenshot 23:30, 00:45 and 04:30 PT. Update docs/data.md and docs/screens.md to match what you built.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/late-night.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "stitch: late-night takeover", closing #38.
```

### 2.5 Map stitch: kit components, @caltrip/data, #24 #25 #26

- **Branch:** `thread/map-stitch`  ·  **Lane:** B  ·  **Agent:** Claude Code (needs the Artifact tool or the canvas)
- **Issue:** #39
- **Owns:** `apps/web/src/map/**`; `apps/web/src/pages/map/**`; `apps/web/src/islands/LiveMap*`; `packages/ui/src/components/PlatformPlan/**`; `tools/map/**`
- **Depends on:** #32 merged (fonts)
- **Absorbs:** #24, #25, #26
- **Acceptance:**
  - apps/web/src/map/stubs is deleted; the map uses @caltrip/ui. Owner decision (2026-10-29): over the map, Sheet's Close does nothing for now; the sheet stays open.
  - Stations, trips and positions come from @caltrip/data; board.ts, scenario.ts, replay.ts, schedule.json and types.ts in apps/web/src/map/data are gone. corridor.json and connections.json may stay as tools/map output generated from real GTFS, labelled as such, until @caltrip/data covers regional operators.
  - PlatformPlan gains trackLabels and a per-train direction, with preview.html updated, in a PR labelled kit; the Design System is republished from that PR's merge (Claude session).
  - #24, #25 and #26 fixed and closed with screenshots of each tier.
  - MapLibre stays off every non-map route; axe clean on each tier in both themes.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/map.md, docs/kit.md (Map section), docs/handoff/map.md ("Stand-ins to swap") and issues #24, #25, #26. You are task 2.5 (map-stitch), lane B: create branch thread/map-stitch from main. You own apps/web/src/map/**, apps/web/src/pages/map/**, the LiveMap island, tools/map/** and packages/ui/src/components/PlatformPlan/**. Don't edit packages/data: if a query is missing, open an issue labelled data and keep a thin adapter in apps/web/src/map until it lands.

1. Kit PR (label kit): PlatformPlan gets trackLabels (29 stations publish no track numbers) and a per-train direction. Update its README and preview.html. A Claude session republishes the Design System after it merges; a Gemini session builds tools/design-system/dist/ds and says a Claude session must publish.
2. Swap apps/web/src/map/stubs for @caltrip/ui and delete the folder. The owner decided (2026-10-29) that over the map Sheet's Close does nothing for now: the sheet stays open and keeps resizing from its handle. Hide or no-op Close on the map without changing the kit Sheet's dialog behaviour elsewhere.
3. Move stations, trips and positions onto @caltrip/data and delete the stand-ins in apps/web/src/map/data. corridor.json and connections.json are generated from real GTFS by tools/map and may stay, labelled.
4. Fix #24 (Line tier), #25 (Area tier bus routes) and #26 (Station tier uses the kit PlatformPlan with the Diridon plan).

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/map-stitch.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PRs titled "map: …", the last one closing #24 #25 #26 and #39.
```

### 2.6 Stitch exit check: every route, both themes, screenshots in the handoff

- **Branch:** `docs/stitch-exit`  ·  **Lane:** —  ·  **Agent:** Claude Code or Gemini
- **Issue:** #40
- **Owns:** `docs/handoff/stitch.md`; docs/handoff/stitch/** (screenshots)
- **Depends on:** 2.4 merged; 2.5 merged
- **Acceptance:**
  - No stubs (apps/web/src/stubs, apps/web/src/map/stubs) and no hand-written fixtures (apps/web/src/data, the map stand-ins) remain; the grep commands in #34 return 0.
  - All deviation issues from Phase 2 are closed, or reopened with what's left.
  - axe clean on every route at 390×844 and 1440×900 in both themes.
  - Screenshots of every route in both themes at both widths, committed under docs/handoff/stitch/ and linked from docs/handoff/stitch.md, with per-page script (gzip and brotli) against the 70 KB budget.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini, then every file in docs/handoff/. You are task 2.6 (stitch exit check): create branch docs/stitch-exit from main. You change no code; you verify Phase 2's exit criteria in issue #34 and record the result.

Run the checks in #34 › "Verify the snapshot". Build the app, then at 390×844 and 1440×900 in light and dark: screenshot every route (/, /plan, /ride/526, /stations, a station page, /timetable, /alerts, /map, /map/san-jose-diridon, /map/san-jose-diridon/platforms), run axe, tab through each page with the keyboard, and confirm Archivo is loaded. Measure script per page (gzip and brotli). Write docs/handoff/stitch.md with the results and the screenshots (compressed PNG or WebP under docs/handoff/stitch/). Open an issue for every failure instead of fixing it here.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/stitch.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "docs: stitch exit check", closing #40.
```

## Phase 3 — live and deployed

### 3.1 live-wire: browser SSE client, pnpm live:dev, real schedule, vehicles stream

- **Branch:** `thread/live-wire`  ·  **Lane:** C  ·  **Agent:** Claude Code or Gemini
- **Issue:** #41
- **Owns:** packages/data/src/live/**, packages/data/test/live.test.ts, packages/data/test/fixtures/511/**; packages/data/package.json (exports only); `services/live/**`; root package.json scripts
- **Depends on:** nothing, start any time
- **Acceptance:**
  - A browser-safe client in packages/data/src/live: subscribe(stationId | tripId | "vehicles") over EventSource with Last-Event-ID resume, exposing a snapshot plus asOf/stale; falls back to the fixture replay when the service is unreachable. No apps/web changes.
  - pnpm live:dev at the root runs services/live on :8787 with CORS for localhost:4321, replaying testdata without TRANSIT_511_API_KEY.
  - The Docker SCHEDULE default is packages/data/generated/caltrain.json, and the service reads it.
  - A test on each side shows Diridon northbound at the fixture time is 153, 527, 155 in both the Go service and @caltrip/data.
  - A vehicles stream for the map.
  - A busier weekday-evening replay recorded from 511 (real polls, labelled illustrative when replayed) if the key is available on the devbox; otherwise an issue saying it still needs recording.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/data.md, docs/live-service.md, services/live/README.md, docs/handoff/live.md and docs/handoff/data.md. You are task 3.1 (live-wire), lane C: create branch thread/live-wire from main. You own packages/data/src/live/**, its tests and 511 fixtures, packages/data/package.json's exports, services/live/** and root package.json scripts. Don't touch apps/web, packages/ui or packages/data/src/{gtfs,fixtures,index.ts} (lane A).

Goal: the web app can consume live data with one import, with or without a 511 key.
1. A browser-safe client in packages/data/src/live (its own export, e.g. @caltrip/data/live/browser, no Node imports): subscribe(stationId | tripId | "vehicles") over EventSource with Last-Event-ID resume, a snapshot plus asOf and stale; falls back to the fixture replay when the service is unreachable. Tests with a fake EventSource.
2. services/live loads packages/data/generated/caltrain.json (adapt to the keys the data package emits) and the Dockerfile's SCHEDULE default points at it. Add a vehicles stream for the map.
3. pnpm live:dev at the root runs the service on :8787, replaying testdata without TRANSIT_511_API_KEY, with CORS for localhost:4321.
4. A test on both sides: Diridon northbound at the fixture time is 153, 527, 155.
5. If the key is set on this devbox and it is a weekday evening PT, record a busier replay into testdata within the 60 req/h quota; otherwise open an issue for it.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/live-wire.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. go test -race ./... and gofmt clean. PR titled "live-wire: SSE client and dev service", closing #41.
```

### 3.2 Wire live into the app: Now, Station, Ride, Map; OfflineBanner

- **Branch:** `thread/live-in-app`  ·  **Lane:** A+B  ·  **Agent:** Claude Code or Gemini
- **Issue:** #42
- **Owns:** apps/web/** (all of it, map included; lanes A and B are finished by then) except astro.config.mjs and wrangler.*
- **Depends on:** 2.4 merged; 2.5 merged; 3.1 merged
- **Acceptance:**
  - Now, Station, Ride and Map subscribe through the 3.1 client after hydration; the HTML still renders the schedule first.
  - LiveDot shows freshness and every live value says live, stale (with age) or schedule; nothing illustrative appears where the live feed has a value.
  - OfflineBanner is driven by sw.js / navigator.onLine and appears with JS on.
  - Tested against pnpm live:dev (replay) and against a stopped service (fallback); screenshots of fresh, stale and offline states.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/live-service.md, docs/screens.md, docs/map.md and docs/handoff/live-wire.md. You are task 3.2 (live-in-app): create branch thread/live-in-app from main. You own all of apps/web except astro.config.mjs and wrangler.*.

Wire the live client from @caltrip/data into Now, Station, Ride and the Map's vehicle layer (replacing any remaining replay stand-in). Islands subscribe after hydration; the server HTML keeps rendering the schedule. Show LiveDot freshness, and label every value live, stale (with its age) or schedule; drop the illustrative layer wherever a live value exists. Hook OfflineBanner to apps/web/public/sw.js and online/offline events. Test with pnpm live:dev running and with it stopped. Keep island script within the 70 KB budget or record the overage.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/live-in-app.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "live: wire into the app", closing #42.
```

### 3.3 Deploy: Cloudflare Pages previews per PR, production from main, live-hosting ADR

- **Branch:** `thread/deploy`  ·  **Lane:** D  ·  **Agent:** Claude Code or Gemini
- **Issue:** #43
- **Owns:** .github/workflows/deploy.yml (new); `apps/web/astro.config.mjs`; `apps/web/wrangler.*`; README.md › Deploy; `docs/adr/0001-live-hosting.md`
- **Depends on:** nothing, start any time
- **Acceptance:**
  - A workflow builds with Node 26 + corepack and deploys apps/web/dist with wrangler: a preview URL commented on every PR, production from main.
  - It expects CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID as repository secrets and PMTILES_URL as a Pages env var; no values in the repo. Forked PRs skip the deploy cleanly.
  - actionlint passes; the PR shows that pnpm build output is what wrangler would upload.
  - docs/adr/0001-live-hosting.md compares Fly.io, Cloud Run and Cloudflare Containers for services/live (SSE, 60 req/h quota, cost, region) and leaves the decision to the owner.
  - README › Deploy says exactly what the owner creates in Cloudflare and GitHub.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/handoff/screens.md, docs/handoff/map.md, docs/live-service.md and .github/workflows/ci.yml. You are task 3.3 (deploy), lane D: create branch thread/deploy from main. You own .github/workflows/deploy.yml, apps/web/astro.config.mjs, apps/web/wrangler.*, README.md's Deploy section and docs/adr/0001-live-hosting.md. Leave ci.yml alone.

Goal: a preview URL per PR and production from main on Cloudflare Pages, static output (add @astrojs/cloudflare only if /map's tiles need headers, and say why). The workflow builds with Node 26 + corepack and deploys with wrangler; it names CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID (repository secrets) and PMTILES_URL (Pages env var) without values, and skips cleanly when secrets are absent (forks, before the owner sets them up). Never request or paste a token. Prove it with actionlint and by showing the build output wrangler would upload. Write the ADR comparing Fly.io, Cloud Run and Cloudflare Containers for services/live; the owner decides.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/deploy.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "deploy: Cloudflare Pages previews", closing #43. The handoff lists what the owner must do by hand.
```

### 3.4 Tiles: production PMTiles on R2, PMTILES_URL in Pages

- **Branch:** `thread/tiles`  ·  **Lane:** D  ·  **Agent:** Claude Code or Gemini
- **Issue:** #44
- **Owns:** tools/map/upload-*.mjs and tools/map/README.md (upload section); .github/workflows/tiles.yml (new)
- **Depends on:** 3.3 merged; 2.5 merged (lane B is done with tools/map); Owner: R2 bucket and Cloudflare secrets
- **Acceptance:**
  - A manually dispatched workflow (or documented script) builds the z7–14 extract with tools/map and uploads it to the owner's R2 bucket with the right CORS and range-request headers.
  - PMTILES_URL is documented for the Pages env; a preview deploy loads production tiles on /map (screenshot at an Area zoom showing z11+ detail).
  - No credentials in the repo or the PR.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read docs/map.md, tools/map/README.md and docs/handoff/deploy.md. You are task 3.4 (tiles), lane D: create branch thread/tiles from main. You own tools/map's upload script and README section and .github/workflows/tiles.yml.

Add a workflow_dispatch workflow that runs tools/map's tile extract (z7–14, ≤ 40 MB) and uploads it to the R2 bucket named in a repository variable, with CORS for the Pages domains and range requests. Document setting PMTILES_URL in the Pages project. If the owner's secrets aren't set yet, ship the workflow, say so, and verify locally that the extract meets the budget.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/tiles.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "map: production tiles on R2", closing #44.
```

### 3.5 GTFS freshness: scheduled regeneration that opens a PR

- **Branch:** `thread/gtfs-refresh`  ·  **Lane:** F  ·  **Agent:** Claude Code or Gemini
- **Issue:** #45
- **Owns:** .github/workflows/gtfs-refresh.yml (new); `packages/data/scripts/**`; packages/data/generated/** (only through the workflow's PRs)
- **Depends on:** nothing, start any time
- **Acceptance:**
  - A weekly scheduled (and manually dispatchable) workflow runs pnpm --filter @caltrip/data gtfs with the key from a secret, then pnpm build && pnpm check.
  - When generated/caltrain.json changes it opens or updates one PR (branch data/gtfs-refresh) whose description names the new feed version and summarises the diff (stations, trips, fares changed).
  - No change means no PR. The key never appears in logs.
  - Uses one 511 request per run, within the 60 req/h quota.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini. Then read packages/data/README.md, packages/data/scripts/gtfs.mjs and docs/handoff/data.md. You are task 3.5 (gtfs-refresh), lane F: create branch thread/gtfs-refresh from main. You own .github/workflows/gtfs-refresh.yml and packages/data/scripts/**.

Add a weekly (and workflow_dispatch) workflow: regenerate packages/data/generated with the key from the TRANSIT_511_API_KEY secret, run pnpm build && pnpm check, and if the output changed open or update a single PR from data/gtfs-refresh with the feed version and a summary of what changed (add a small summary script under packages/data/scripts). No change, no PR. Mask the key. Validate with actionlint, and run the summary script against a hand-modified copy of caltrain.json to show its output in the PR.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/gtfs-refresh.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "data: scheduled GTFS refresh", closing #45.
```

## Phase 4 — refine to the canvas and the budgets

### 4.1 Script budget: island pages at or under 70 KB gzip

- **Branch:** `thread/script-budget`  ·  **Lane:** A  ·  **Agent:** Claude Code or Gemini
- **Issue:** #46
- **Owns:** apps/web/** except apps/web/public/sw.js and OfflineBanner wiring (4.4); apps/web/astro.config.mjs (lane D is done by then); `docs/adr/0002-island-runtime.md`
- **Depends on:** 3.2 merged; 3.3 merged
- **Acceptance:**
  - Measured first: per-page gzip and brotli, split into framework and app code, in the ADR.
  - docs/adr/0002-island-runtime.md weighs Preact compat for islands, the Now hero as HTML with a tiny disclosure island, and one shared React chunk, and records the choice.
  - Every island page is at or under 70 KB gzip; /map's initial script (before the lazy MapLibre chunk) too.
  - No behaviour or a11y regressions: axe clean in both themes, screenshots unchanged.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini, then docs/handoff/stitch.md. You are task 4.1 (script-budget): create branch thread/script-budget from main. You own apps/web (except sw.js and the OfflineBanner wiring, which are 4.4's), astro.config.mjs and docs/adr/0002-island-runtime.md.

Get every island page to 70 KB gzip or less (today 73–76 KB; /map 96 KB before its lazy chunks). Measure first, splitting framework from app code. Try the options in issue #34 › 4.1 (Preact compat for islands, keeping the kit's React 18/19 compatibility; the Now hero as HTML with a tiny island; one shared React chunk), write the ADR with the numbers, then implement the winner.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/script-budget.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "perf: island script budget", closing #46.
```

### 4.2 Real performance: Lighthouse CI and RUM against the Budgets board

- **Branch:** `thread/real-perf`  ·  **Lane:** D  ·  **Agent:** Claude Code or Gemini
- **Issue:** #47
- **Owns:** .github/workflows/lighthouse.yml (new); lighthouserc.* (new); apps/web/src/components/Rum.astro (new) and its one include in Base.astro
- **Depends on:** 3.3 merged (preview URLs); 4.1 merged (it owns apps/web until then); Owner: a Cloudflare Web Analytics token (or another RUM choice)
- **Acceptance:**
  - Lighthouse CI runs against each PR's preview URL with a mid-range Android on 4G profile and fails on LCP > 2.0 s, CLS > 0.05 or the script budget.
  - RUM collects LCP, INP and CLS from production at p75, with no cookies and no personal data; the snippet is skipped when the token is unset.
  - The PR reports current numbers against the Budgets board.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini, then docs/handoff/deploy.md. You are task 4.2 (real-perf): create branch thread/real-perf from main. You own .github/workflows/lighthouse.yml, lighthouserc.* and a new Rum.astro component included once from Base.astro.

Add Lighthouse CI against each PR's preview URL (mid-range Android, 4G) asserting the Budgets board: LCP ≤ 2.0 s, CLS ≤ 0.05, script ≤ 70 KB gzip; report INP from RUM. Add privacy-respecting RUM (Cloudflare Web Analytics or web-vitals to a beacon), off when its token is unset. Report the current numbers in the PR.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/real-perf.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "perf: Lighthouse CI and RUM", closing #47.
```

### 4.3 Canvas parity: install the Design System on the canvas and compare with the deployed app

- **Branch:** `docs/canvas-parity`  ·  **Lane:** —  ·  **Agent:** Claude Code (needs the Artifact tool or the canvas)
- **Issue:** #48
- **Owns:** `docs/handoff/canvas-parity.md`; the Claude Design canvas (owner's account)
- **Depends on:** 2.6 merged; 3.3 merged (a deployed page to compare); Claude session (Artifact tool)
- **Acceptance:**
  - The published Design System "Caltrip" is installed on the canvas and its boards mount window.Caltrain.*.
  - Each board compared with the deployed page at the same width and theme; one issue per deviation, labelled screen or kit.
  - Boards the app has superseded are marked so on the canvas.

```
Read CLAUDE.md, then docs/screens.md and docs/handoff/stitch.md. This task needs Claude Code with the Artifact tool. You are task 4.3 (canvas-parity): create branch docs/canvas-parity from main.

Install the published Design System "Caltrip" (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd) on the canvas (https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X). For each board, screenshot the deployed page at the same width and theme and compare. File one issue per deviation (labels screen or kit) and mark boards the app has superseded. Record the comparison in docs/handoff/canvas-parity.md.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/canvas-parity.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "docs: canvas parity", closing #48.
```

### 4.4 Offline: sw.js keeps the timetable and last live times; OfflineBanner copy

- **Branch:** `thread/offline`  ·  **Lane:** A  ·  **Agent:** Claude Code or Gemini
- **Issue:** #49
- **Owns:** `apps/web/public/sw.js`; apps/web OfflineBanner wiring; packages/ui/src/components/OfflineBanner/** (copy only)
- **Depends on:** 3.2 merged
- **Acceptance:**
  - Offline (Playwright context.setOffline), /timetable and the last-visited station render from cache.
  - The last live times are shown with their age and labelled stale, never as current.
  - OfflineBanner copy finalised (run it past the ux-copy guidance) in both the kit and the app; screenshots of each offline state in both themes.
  - sw.js updates cleanly on a new deploy (versioned cache, old caches deleted).

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini, then docs/screens.md and docs/handoff/live-in-app.md. You are task 4.4 (offline): create branch thread/offline from main. You own apps/web/public/sw.js, the OfflineBanner wiring in apps/web and OfflineBanner's copy in packages/ui.

Make the service worker keep the timetable, visited station pages and the last live snapshot, with a versioned cache that cleans up on deploy. Offline, show the last live times with their age and the stale label. Finalise OfflineBanner's copy. Test with Playwright's offline mode.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/offline.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. For UI changes: Playwright screenshots and an @axe-core/playwright scan (WCAG 2.2 A/AA) at 390×844 and 1440×900 in light and dark, under the real web fonts (check document.fonts reports Archivo loaded). PR titled "offline: cache and banner", closing #49.
```

### 4.5 Facts: re-source claims before they appear as fact

- **Branch:** `docs/facts`  ·  **Lane:** A  ·  **Agent:** Claude Code or Gemini
- **Issue:** #50
- **Owns:** docs/facts.md (new); the specific copy strings it corrects in apps/web and packages/data/src/fixtures
- **Depends on:** 4.1 merged (so no other thread is editing apps/web)
- **Acceptance:**
  - docs/facts.md lists each claim with a primary source and date, or marks it unsourced: Express SF–SJ in 59 min (GTFS says 60), the heritage line, the Kerouac / Third and Townsend material, the Jan 1, 2027 fare change, the Dec 5 Holiday Train.
  - In the app, unsourced claims are removed or labelled illustrative; sourced ones cite the source in a footnote or the data's provenance.
  - No timetable value is invented.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini, then docs/data.md. You are task 4.5 (facts): create branch docs/facts from main.

Re-source every factual claim the app makes beyond the GTFS: "Express SF–SJ in 59 min" (the GTFS fastest is 60 min), the heritage line, the Kerouac / Third and Townsend material, the Jan 1, 2027 fare change and the Dec 5 Holiday Train. Write docs/facts.md with each claim, its primary source and the date checked. Then fix the copy: correct it, cite it, or label it illustrative. Grep apps/web and packages/data/src/fixtures for other unsourced claims and add them.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/facts.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "docs: sourced facts", closing #50.
```

### 4.6 Design System producer: keep createdOnFiles stable across builds

- **Branch:** `thread/ds-producer`  ·  **Lane:** E  ·  **Agent:** Claude Code or Gemini
- **Issue:** #51
- **Owns:** `tools/design-system/**`
- **Depends on:** nothing, start any time
- **Acceptance:**
  - Two consecutive pnpm ds:build runs with no source change produce byte-identical dist/ds output, createdOnFiles included.
  - A changed component changes only that component's markers.
  - pnpm check's --check mode fails if the output isn't reproducible.
  - The publish steps in tools/design-system's README no longer need the marker restored by hand.

```
Read CLAUDE.md if you are Claude Code, AGENTS.md if you are Gemini, then tools/design-system/README.md and build-ds.mjs. You are task 4.6 (ds-producer), lane E: create branch thread/ds-producer from main. You own tools/design-system/** only.

Every pnpm ds:build re-stamps createdOnFiles, so each publish has to restore the published marker by hand. Make the producer deterministic: derive markers from content (or keep the existing marker when the file's content hash is unchanged), so two builds with no source change are byte-identical. Add that as an assertion to the --check mode. Update the README's publish steps.

Follow docs/threads.md › Pass 3 › "Every task": branch from main, stay inside the paths you own (open an issue with the owning lane's label for anything else), pnpm build && pnpm check green, PRs to main with gh pr create --base main and never stacked, never merge, and put docs/handoff/ds-producer.md (format: docs/handoff/TEMPLATE.md) in your final PR, with issues opened for anything left over. PR titled "ds: stable createdOnFiles", closing #51.
```

## Phase 5 — beyond the first release (proposals; don't build without the owner)

- Real connecting-operator times from the regional GTFS: VTA, BART, SamTrans, ACE, Capitol Corridor, Santa Cruz METRO (511 operator `CR`). Elevator status from the BART API.
- Station facilities: elevator presence from GTFS, status from the live feed.
- A Search route (the component exists).
- Web Push for saved trips and targeted alerts.
- More languages behind the EN button, with human translations.
- PWA install and app shortcuts.
- Voice and AI ideas from the brief, under one rule: models produce words and speech only, and every number comes from a feed.

## Needs the owner

- Merge PRs.
- ~~Decide what Sheet's Close means over the map~~: does nothing for now (2026-10-29, #39).
- ~~Pick where `services/live` is hosted (ADR from #43)~~: Fly.io, one Machine in `sjc` (2026-11-11, `docs/roadmap.md` › D1).
- Cloudflare: create an account, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repo secrets, create an R2 bucket for tiles, and (for 4.2) a Web Analytics token (coming later).
- ~~GitHub: add `TRANSIT_511_API_KEY` as a repo secret and allow Actions to create pull requests~~: done 2026-10-29 (for #45).
- 511: request a higher quota so polls can run every 15 s; `docs/live-service.md` › Behaviour says what to change once it is granted. The repo has no contact address for the request. ~~Confirm `TRANSIT_511_API_KEY` is set in the boxes.dev env~~: a key kept for devboxes is in the project's environment file (2026-11-25).
- Spawn the threads in the order above.

