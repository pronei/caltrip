# Handoff — `deploy` thread

Task 3.3 (#43), lane D, branch `thread/deploy`. Delete at the end of the pass once the specs carry what is still true.

## Shipped

- `.github/workflows/deploy.yml`: one job, `pages`, that runs on pull requests, pushes to `main`, and manual dispatch.
  - A gate step decides whether to deploy. It skips with a `::notice` for forked PRs, or when `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing. Builds still run in both cases.
  - Node from `.nvmrc` (26), `corepack enable`, `pnpm install --frozen-lockfile`, then `pnpm --filter @caltrip/ui tokens && pnpm --filter @caltrip/web build`.
  - Creates the Pages project `caltrip` (production branch `main`) on the first deploy if it doesn't exist.
  - Reads `PMTILES_URL` from the Pages project's plain-text env vars for this environment (preview or production) through the Cloudflare API. It passes the value to the build, because `MapPage.astro` bakes it into static HTML. It warns when the value is unset.
  - Writes what `apps/web/dist` holds to the run summary: file count, size, largest file and top-level sizes.
  - Runs `wrangler@4.156.0 pages deploy apps/web/dist --project-name caltrip --branch <head ref | main>`. The URLs come from wrangler's `WRANGLER_OUTPUT_FILE_PATH` record (`pages-deploy-detailed`: `url`, `alias`).
  - On PRs it upserts one comment, found by the marker `<!-- caltrip-pages-preview -->`, with the branch alias, this commit's URL, and whether production tiles were used.
  - Permissions: `contents: read`, `pull-requests: write`. Per-PR concurrency cancels superseded preview runs.
- `README.md` › Deploy: the six steps the owner does in Cloudflare and GitHub.
- `docs/adr/0001-live-hosting.md`: Fly.io vs Cloud Run vs Cloudflare Containers for `services/live`. The decision is left open.

## Owner: do these by hand (README › Deploy has the details)

1. Create a Cloudflare API token with **Account → Cloudflare Pages → Edit** only.
2. Copy the Cloudflare **Account ID**.
3. Add GitHub repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Merge to `main` (or dispatch `deploy`). The first run creates the `caltrip` Pages project.
5. After 3.4 (#44) uploads tiles to R2, set `PMTILES_URL` as a **plain-text** variable in both the Production and Preview Pages environments, then re-run the deploy.
6. Optionally add a custom domain, and choose a host for `services/live` from the ADR.

## Stubbed or deferred

- **Basemap on Pages without `PMTILES_URL`.** Pages returns `200` to range requests, so the `/map/dev.pmtiles` fallback fails in pmtiles' `FetchSource`. I reproduced this locally with a server that ignores `Range`. Unblocked by #44 plus owner step 5; graceful fallback is tracked in #57.
- **Cache headers** (`_headers` in `apps/web/public`, lane A): #58.
- **Live service deploy**: waits on the owner's ADR decision and on 3.1 (#41).

## Deviations from the spec

- **No `apps/web/wrangler.*`.** A Pages Wrangler file becomes the source of truth for the project's configuration, and the dashboard can no longer edit the fields it covers ([Pages › Wrangler configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)). That would fight "PMTILES_URL as a Pages env var". Everything a file would carry is a flag in the workflow (`--project-name`, the output dir) or set by `pages project create`.
- **`apps/web/astro.config.mjs` unchanged.** Static output deploys as-is. **No `@astrojs/cloudflare`**: the tiles need byte-range responses rather than headers. An adapter only adds Functions for on-demand routes and wouldn't change how Pages serves static files. R2 (3.4) serves ranges natively.
- **PMTILES_URL is read at build time, not runtime.** The value is baked into HTML, so the workflow fetches the Pages variable through the API before building. It must be `plain_text`, because the API doesn't return secret values.

## Known bugs and rough edges

- The PR comment's tiles note shows only whether `PMTILES_URL` was set, not whether the URL works.
- Preview aliases follow Pages' branch slug (`thread/deploy` → `thread-deploy.caltrip.pages.dev`); very long branch names get truncated by Pages.
- Not run against Cloudflare: no secrets exist on the repo yet, so this PR's run shows the skip path. The deploy path was checked by actionlint (with shellcheck), by running the gate, jq and listing logic locally against sample API and wrangler output, and against wrangler 4.156.0's source for the output record's field names.

## Noticed outside scope

- #57 — map: dev-fixture fallback can't load on Pages.
- #58 — perf: `_headers` for immutable `/_astro` and no-cache `sw.js`.
