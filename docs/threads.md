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
