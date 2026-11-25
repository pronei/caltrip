# Handoff — `agent-env` thread

What slowed threads down on boxes.dev, from the PRs merged since 2026-11-12 and their handoffs, and what changed so the next ones don't hit it. Delete at the end of the pass once the specs carry what is still true.

## Shipped
- **One browser check.** `pnpm qa:browser` (`apps/web/scripts/qa-browser.mjs`) serves `apps/web/dist/` on a free port of its own (Pages-like: `/x/` → `/x/index.html`, byte ranges for the map's tiles, `404.html`), then runs each main route at 390×844 and 1440×900, light and dark, with `@axe-core/playwright` 4.14.0 (WCAG 2.0–2.2 A/AA tags), a check that an `Archivo` face is *loaded* in `document.fonts` (`check()` is true when no such face exists at all), console errors, and a full-page screenshot. `--routes`, `--out`, `--at`, `--sizes`, `--themes`, `--no-js`. Exits 1 on a violation, a page without Archivo or a route missing from `dist/`; 2 without a build or Chromium. Before this, threads installed axe in scratch folders (#92, #102, #109), skipped it (#123) or tested whatever answered on the port (#121, #171).
- **CI runs it.** The `e2e` job in `.github/workflows/ci.yml` runs `qa:browser --no-js` after the map test, with the clock at the coming Thursday 5:57 PM Pacific so the result doesn't depend on the hour, and uploads `apps/web/qa-output/` when it fails. A violation is now a failed check, which boxes.dev follow-ups report to the thread.
- **e2e never reuses a server** (`apps/web/playwright.config.ts`): a taken port fails the run instead of testing `pnpm dev` or another checkout's build. `E2E_PORT` moves it.
- **Lighthouse skips PRs that ship nothing** (`.github/workflows/lighthouse.yml`): when no file under `apps/web/`, `packages/`, `tools/map/`, the lockfile, `package.json`, `.nvmrc` or `deploy.yml` changed, the `lighthouse / preview` status is set to success with "Skipped: nothing the site ships changed". If the PR's file list can't be read, it runs as before. Takes effect once merged (workflow_run runs main's copy).
- **Agent docs** (`CLAUDE.md`, `AGENTS.md`): the browser check, ports, offline checks against a build, waiting for the `pages` check before ticking the preview box (boxes.dev follow-ups don't fire on "preview ready"), `workflow_dispatch` only from `main`, and the design canvas being unreachable from a devbox.
- **The devbox Template** (boxes.dev, outside the repo): the maintenance script installs the Chromium build the locked `@playwright/test` expects (`playwright install chromium`). The Template had build 1248 cached while 1.65.1 needs 1255, so every devbox downloaded or improvised one.

## Stubbed or deferred
- **Preview basemap.** Previews still build without `PMTILES_URL` (it's read from the Pages project's preview environment). Setting it there needs the R2 bucket's CORS to allow `https://*.caltrip.pages.dev`. Owner's call: Cloudflare settings, not the repo.
- **LCP noise on `/`** (#136): the 2.0 s budget with a median of 3 still flips on web PRs. Owner's call: more runs, a margin, or advisory.

## Deviations from the spec
None.

## Known bugs and rough edges
- `qa:browser` waits for the islands on screen to hydrate (10 s at most) and 400 ms more. Islands further down stay server-rendered, as a rider sees them before scrolling.
- A box build reads `PMTILES_URL` from `apps/web/.env`, so its map asks R2 for tiles from a localhost origin; if the bucket's CORS refuses it, those are console errors, not failures.

## Noticed outside scope
- The project's boxes.dev environment file (`apps/web/.env`) puts a 511 key and `PMTILES_URL` on every box, while `CLAUDE.md` says the devbox needs no secrets. Owner's decision; see the PR.
