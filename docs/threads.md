# Parallel threads on boxes.dev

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

# Pass 2 — stitch

Pass 1 is merged (PRs #1–#17 plus #18 clock fix and #19 cover). The Design System "Caltrip" is published, code-synced and read-only; it is republished from `main` after every kit change (`pnpm ds:build` → publish), so kit threads never need `/design-login`.

Four threads, each owning a disjoint set of paths so they never conflict. Start all four at once after #17, #18 and #19 are merged. Every thread: branch from `main`, PRs target `main`, `pnpm build && pnpm check` green, a `docs/handoff/<thread>.md` in the final PR, issues for anything it can't finish.

| thread | branch | owns | must not touch |
| --- | --- | --- | --- |
| stitch | `thread/stitch` | `apps/web/**` | `packages/**`, `services/**` |
| a11y-dark | `thread/a11y-dark` | `packages/ui/src/tokens/tokens.json`, component CSS and previews | `apps/web/**` |
| live-wire | `thread/live-wire` | `packages/data/src/live/**`, `services/live/**`, root `package.json` scripts | `apps/web/**`, `packages/ui/**` |
| deploy | `thread/deploy` | `.github/workflows/**`, `apps/web/astro.config.mjs`, `apps/web/wrangler.*`, README deploy section | everything else |

### Prompt — stitch

```
Read CLAUDE.md, docs/screens.md, docs/kit.md, docs/data.md and every file in docs/handoff/. You are the `stitch` thread: branch thread/stitch from main. You own apps/web only; do not edit packages/ or services/ (open an issue labelled kit or data instead).

Goal: one coherent app from the merged pieces. In order:
1. Replace every stub in apps/web/src/stubs and apps/web/src/map with the real component from @caltrip/ui (the handoffs list all 26 plus the map's). Delete the stubs folder when it is empty.
2. Make every page read from @caltrip/data instead of apps/web/src/data: the fixture scenario (departures, stopsBetween, fare, positionsAt, alerts, connections) through the queries, not raw literals. Delete apps/web/src/data when nothing imports it. Pass timeZone="America/Los_Angeles" wherever a component takes `now`.
3. Build the late-night takeover on the Now screen from data's last/first-train queries (docs/screens.md › Late night).
4. Wire /map into the TabBar and the station pages into the map's Area and Station tiers; View Transitions across all routes; dark theme from the system setting everywhere.
5. Verify: every route at 390×844 and 1440 in both themes with JS off and on, keyboard-only through each page, axe clean with @axe-core/playwright, script per page measured gzip and brotli and recorded in docs/handoff/stitch.md against the 70 KB budget.
One PR per step, titled "stitch: <step>". Write docs/handoff/stitch.md in the last one.
```

### Prompt — a11y-dark

```
Read CLAUDE.md, docs/kit.md and docs/handoff/kit.md and docs/handoff/screens.md. You are the `a11y-dark` thread: branch thread/a11y-dark from main. You own packages/ui only.

The handoffs report white text on `signal` failing contrast in the dark theme (#FF5A5F is ~3:1) on ServiceBadge express, Button primary and TrainChip express. Fix it at the source: in packages/ui/src/tokens/tokens.json choose a dark-theme `signal` (and `signal-ink` if needed) that keeps the red identity and clears 4.5:1 under white text and 3:1 against `canvas`/`surface`; keep light untouched. Then run every component preview at 390 wide in dark with @axe-core/playwright and fix anything else that fails, in CSS or tokens, never by hiding text. Regenerate tokens.css with pnpm tokens; pnpm build && pnpm check && pnpm ds:build green. One PR titled "kit: dark-theme contrast", with before/after contrast ratios in the description and docs/handoff/a11y-dark.md.
```

### Prompt — live-wire

```
Read CLAUDE.md, docs/data.md, docs/live-service.md, docs/handoff/live.md and docs/handoff/data.md (the data PR description). You are the `live-wire` thread: branch thread/live-wire from main. You own packages/data/src/live, services/live and root package.json scripts; do not touch apps/web or packages/ui.

Goal: the web app can consume live data from the Go service with one import, with or without a 511 key.
1. In packages/data/src/live add a browser-safe client: subscribe(stationId | tripId) over EventSource to services/live's SSE with Last-Event-ID resume, exposing a snapshot and an `asOf`/`stale` flag; falls back to the fixture replay when the service is unreachable.
2. Make services/live load packages/data/generated/caltrain.json and serve the replay from testdata when TRANSIT_511_API_KEY is absent; add `pnpm live:dev` at the root that runs it on :8787; CORS for localhost:4321.
3. Confirm the Go service's departures for Diridon northbound at the fixture time match the data package's (153, 527, 155) in a test on both sides.
PR titled "live-wire: SSE client and dev service"; docs/handoff/live-wire.md.
```

### Prompt — deploy

```
Read CLAUDE.md and docs/handoff/screens.md. You are the `deploy` thread: branch thread/deploy from main. You own .github/workflows, apps/web/astro.config.mjs, apps/web/wrangler.* and the README's deploy section only.

Goal: a preview URL per PR and a production URL from main on Cloudflare Pages, static output (no adapter needed unless /map's tiles require headers; if so, add @astrojs/cloudflare and say why). Add the workflow (build with Node 26 + corepack, deploy with wrangler), the env var names it expects as repository secrets (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID) without values, PMTILES_URL as a Pages env var, and a README section telling the owner exactly what to create in Cloudflare and GitHub. Do not request or paste any token. Prove the workflow is syntactically valid (actionlint) and that `pnpm build` output is what wrangler would upload. PR titled "deploy: Cloudflare Pages previews"; docs/handoff/deploy.md listing what the owner must do by hand.
```
