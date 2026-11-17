# Handoff: `budgets` thread (WP5, #71)

## Shipped

**Script budget (4.1).** Islands render with Preact compat (ADR 0002, option B). `apps/web/astro.config.mjs` uses `@astrojs/preact({ compat: true })`. Absolute aliases send `react`, `react-dom`, `react-dom/client`, `react-dom/server` and the JSX runtimes to the app's `preact`, and a `codeSplitting` group puts all of Preact in one shared chunk. `@astrojs/react`, `react` and `react-dom` are gone from `apps/web`. The kit (`packages/ui`) is unchanged and its tests still run on React 19. The app's tests run the islands on Preact: `test/{transitions,zones}.test.ts` use `@astrojs/preact/container-renderer`, and `test/motion-wiring.test.ts` uses `preact/test-utils`. `scripts/script-size.mjs` counts the `preact` chunk as framework and takes `--max <KB>`; `pnpm check` runs it with `--max 70`, tested in `test/script-size.test.ts`.

Script per page, KB, `pnpm --filter @caltrip/web size`, against `main` @ `d2c7dad`:

| page | `main` gzip | now gzip | now brotli | framework | app | inline |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | 87.5 | **27.7** | 24.9 | 8.5 | 16.1 | 3.1 |
| `/plan/` | 81.5 | **21.9** | 19.6 | 8.5 | 10.3 | 3.1 |
| `/timetable/` | 81.6 | **21.9** | 19.6 | 8.5 | 10.3 | 3.1 |
| `/stations/<id>/` | 81.5 | **21.8** | 19.6 | 8.5 | 10.2 | 3.1 |
| `/stations/` | 73.1 | **14.2** | 12.8 | 8.5 | 2.6 | 3.1 |
| `/ride/<n>/` | 81.1 | **21.4** | 19.3 | 8.5 | 9.8 | 3.1 |
| `/alerts/` | 1.2 | **1.2** | 1.0 | 0 | 0 | 1.2 |
| `/map/…` (before MapLibre) | 102.9 | **43.1** | 37.5 | 8.5 | 31.5 | 3.1 |

All 282 pages are at or under 70 KB gzip.

**Lighthouse CI (4.2).** `.github/workflows/lighthouse.yml` and `lighthouserc.cjs`. The workflow runs on `workflow_run` of `deploy` for pull requests and takes the preview URL of the PR's head commit from deploy's sticky comment. It runs eight pages three times each on Lighthouse's default mobile profile (Moto G Power, slow 4G, simulated). It asserts LCP ≤ 2000 ms, CLS ≤ 0.05 and script ≤ 70 KB on the wire; `/map` is exempt from the wire budget because MapLibre is fetched during load. Results go out three ways: a commit status `lighthouse / preview` on the PR's commit, a sticky comment with the median table, and the reports as an artifact. Nothing goes to public storage.

**RUM (4.2).** `apps/web/src/components/Rum.astro`, included once in `layouts/Base.astro`. It adds Cloudflare Web Analytics' deferred beacon (LCP, INP and CLS; no cookies, no IPs) only when the build has `PUBLIC_CF_BEACON_TOKEN`. Tested in `test/rum.test.ts`.

**Facts (4.5).** `docs/facts.md`: every claim beyond the feed, with source, date and status. The footer now attributes the heritage line to Caltrain, in Caltrain's wording ("rail system", not "railroad"). `facts.heritage` in the fixture matches it, and `docs/data.md` points to `docs/facts.md`.

## Stubbed or deferred

- **RUM is off in production until the owner wires it.** `deploy.yml` isn't in this package's paths, and the issue names no variable. To turn it on: create a Web Analytics site for `caltrip.pages.dev`, store its token as a repository variable, and pass it to the **production** build step only, as `PUBLIC_CF_BEACON_TOKEN: ${{ steps.gate.outputs.environment == 'production' && vars.<NAME> || '' }}`. The owner picks the variable name. The token is public; it ends up in the HTML.
- **Lighthouse runs from `main`'s copy of the workflow.** `workflow_run` always does, so this PR can't trigger its own run. Its numbers below come from running `lighthouserc.cjs` by hand against this PR's preview.

## Deviations from the spec

- **The wire budget in Lighthouse is in transfer bytes**, which Pages sends as brotli. The gzip budget is held by `pnpm check` on every page, including `/map`.
- **INP is not asserted in CI.** Lighthouse can't measure it without real input. It comes from RUM.

## Known bugs and rough edges

- **CLS fails the board on five pages, already on `main`.** Measured with the same config against production `main` (median of 1), then this branch's build locally:

  | page | LCP `main` | CLS `main` | script on the wire, `main` | CLS, this branch |
  | --- | --- | --- | --- | --- |
  | `/` | 1.82 s | 0.078 | 95.7 KB | 0.078 |
  | `/plan/` | 1.21 s | **0.265** | 89.1 KB | 0 |
  | `/timetable/` | 1.25 s | **0.652** | 89.8 KB | 0.625 |
  | `/stations/san-jose-diridon/` | 0.96 s | **0.111** | 90.8 KB | 0 |
  | `/ride/526/` | 1.84 s | 0.051 | 84.2 KB | 0.051 |
  | `/stations/`, `/alerts/` | ≤ 0.92 s | 0 | ≤ 72.6 KB | 0 |
  | `/map/` | 1.50 s | 0 | 108.6 KB | 0 |

  The cause is the hydration swap WP4 designed (`docs/handoff/live-in-app.md` › The rider's clock). Pages ship the whole day, and after hydration the island replaces it with what's next, or with a one-line "Loading…" first, on the Timetable (`TimetableIsland.tsx`, `setData("loading")`). The footer moves with it. Fixing it changes what those screens show before and after hydration, so it isn't in this package: #95, since fixed (`docs/handoff/hydration-cls.md`).
- **`/map` TBT is about 19 s in headless Chrome.** That's MapLibre on software WebGL. It's not asserted, and real devices have a GPU.

## Noticed outside scope

- The kit still carries the wrong and unattributed claims: the HeritageLine default text, Legend's `preview.html` ("Express, 59 min SF–SJ") and the `docs/kit.md` HeritageLine line: #96 (`kit`).
- At 390 the footer's route mark paints through the full-screen map on `/map/*`, the same layering as #83 (already on `main`).

## Verification

`pnpm build && pnpm check` green: 71 data tests, 133 kit tests, 114 web tests, 0 type errors, `honest.mjs` clean, `script-size --max 70` passing on 282 pages. `actionlint` clean.

Playwright against `main`'s build, with the clock fixed at Thu Nov 19 2026, 5:57 PM, reduced motion, at 390×844 and 1440×900 in light and dark, on 11 routes (`/`, `/plan/`, `/ride/526/`, `/stations/`, two station pages, `/timetable/`, `/alerts/`, `/map/`, `/map/san-jose-diridon/`, its platforms):

- **After the Preact switch alone:** 44 of 44 screenshots pixel-identical, no console errors, `@axe-core/playwright` (WCAG 2.2 A/AA) clean, Archivo loaded.
- **After the facts commit:** only the footer differs, because the attributed line wraps once more at 390. Screenshots are in `docs/handoff/budgets/`.
- **Interactions:** every button, checkbox, radio, tab and summary in an island (41 controls on 9 routes, both widths) gives the same URL, focus, ARIA state and island text as `main`. Typing "pal" into station search and pressing Enter goes to Palo Alto on both.
- **Live:** under `astro dev` against `pnpm live:dev` (replay), Now, Ride, Station, Map, Alerts and Plan show the same live text as `main` (on-time states, "Live · n s ago", illustrative labels), and the map draws the same 16 train chips.
