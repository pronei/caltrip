# Caltrip

An unofficial, HTML-first rethink of caltrain.com, built with a design system that lives in code. Not affiliated with Caltrain or the Peninsula Corridor Joint Powers Board; no Caltrain or partner-agency marks are used.

## Map

| path | what |
| --- | --- |
| `apps/web` | the web app: Astro 7, React 19 islands (moving to Preact compat with PR #97, ADR 0002), static output, offline timetable later |
| `packages/ui` | the design system: `tokens.json` → `tokens.css`, base styles, React components with guidelines and previews |
| `tools/design-system` | builds the Design System artifact files from `packages/ui` (`pnpm ds:build`) |
| `services/live` | reserved: the Go GTFS-Realtime ingest and SSE API |

## Run

Node 26, pnpm 10 (`corepack enable` installs the pinned one).

```sh
pnpm install
pnpm dev          # http://localhost:4321
pnpm build        # tokens → app → design-system files
pnpm check
```

Local settings live in `apps/web/.env` (see `.env.example`). On boxes.dev the project's environment file writes it on every box, with a 511 key kept for devboxes and `PMTILES_URL`; production's 511 keys are the Fly.io secret and the Actions secret. Only the data scripts read the key (`pnpm --filter @caltrip/data gtfs` and the `tools/map` builders); the app never does.

## Deploy

Cloudflare Pages hosts the static build of `apps/web`. `.github/workflows/deploy.yml` builds it with Node 26 and corepack, then uploads `apps/web/dist` with wrangler. Every pull request gets a preview URL in a comment, and every push to `main` deploys production, except those that change only `docs/` and the root's Markdown: they skip this workflow and `ci.yml` alike (`paths-ignore`), since none of it is in the site. The build takes no secrets of its own, and nothing is configured in the repo beyond the project name (`caltrip`, `PAGES_PROJECT` in the workflow).

What the owner sets up by hand, once:

1. **Cloudflare → My Profile → API Tokens → Create token → Custom token**, with one permission: *Account → Cloudflare Pages → Edit*, scoped to your account. Copy the token straight into step 3; don't paste it anywhere else.
2. **Cloudflare dashboard**: copy your **Account ID** (Workers & Pages → Overview, right-hand column).
3. **GitHub → Settings → Secrets and variables → Actions → New repository secret**: `CLOUDFLARE_API_TOKEN` (step 1) and `CLOUDFLARE_ACCOUNT_ID` (step 2).
4. **Merge to `main`** (or run the workflow from the Actions tab). The first deploy creates the Pages project `caltrip`, with `main` as its production branch, at `https://caltrip.pages.dev`.
5. **Workers & Pages → caltrip → Settings → Variables and Secrets**: add `PMTILES_URL` as a plain-text variable (not a secret) in both **Production** and **Preview**, set to the R2 URL of `caltrain-corridor.pmtiles` (task 3.4 uploads it). The workflow reads it from the Pages project at build time, because the map's tile URL is baked into the static HTML. Re-run the latest deploy afterwards.
6. Optional: **Custom domains** on the Pages project.

Without the two secrets, the workflow still builds, lists what it would upload in the run summary, and skips the deploy with a notice. Pull requests from forks always skip it, because forks get neither secret.

Without `PMTILES_URL`, `/map` points at the committed `/map/dev.pmtiles`. Pages answers range requests with a full `200`, which the PMTiles client rejects, so the deployed map has no basemap until step 5 is done.

### Live service (Fly.io)

`services/live` runs on Fly.io as the app `caltrip-live`: one Machine in `sjc`, always on, restarted if it exits, with a health check on `/healthz` ([ADR 0001](docs/adr/0001-live-hosting.md), [`services/live/fly.toml`](services/live/fly.toml)). Exactly one Machine may run, because two pollers would spend 511's 60 requests an hour twice. `.github/workflows/deploy-live.yml` deploys it on every push to `main` that touches `services/live/**` or `packages/data/generated/caltrain.json` (the image bakes in the schedule), then checks there is one Machine and that an SSE stream stays open past Fly's 60 s proxy idle timeout with heartbeats arriving as sent. Pull requests that touch those paths run `flyctl config validate --strict` only. Without `FLY_API_TOKEN` the workflow skips with a notice. It can also be run by hand from the Actions tab.

What the owner sets up, once:

1. **Fly.io → create the app** `caltrip-live` (`fly apps create caltrip-live`), with no Machine yet.
2. **The 511 keys as a Fly secret:** `fly secrets set TRANSIT_511_API_KEYS="key1,key2,…" --app caltrip-live --stage` (one or more **authorized** keys, separated by commas, spaces or newlines; polled in round-robin, each within its own 60/hr; see [`services/live/README.md`](services/live/README.md)). It applies on the next deploy and never goes in the repo or GitHub. In production the service refuses to start without a key (`REQUIRE_511_KEY=1` in `fly.toml`) rather than serve the recorded replay.
3. **A deploy token:** `fly tokens create deploy --app caltrip-live`, stored as the repository secret **`FLY_API_TOKEN`** (GitHub → Settings → Secrets and variables → Actions).
4. **Merge to `main`.** The first deploy creates the Machine (`--ha=false`, so one). Check `https://caltrip-live.fly.dev/healthz`: `"source": "511"` and each feed's `ageSeconds`.
5. **Point the web app at it:** add the repository **variable** (not a secret) **`PUBLIC_LIVE_URL`** = `https://caltrip-live.fly.dev`, then re-run the latest `deploy` workflow on `main`. The web build bakes the URL into the pages. Until it is set, every page shows the published schedule only, labelled as such.

### Error monitoring (Sentry)

Sentry org `ucsc-7id` has two projects: `caltrip-frontend` (the browser) and `caltrip-live` (the Go service). Both are off until their DSN is set, so dev builds and forks send nothing.

- **Web:** the repository **variable** (not a secret) **`PUBLIC_SENTRY_DSN`** = the DSN of `caltrip-frontend` (sentry.io › Settings › Projects › caltrip-frontend › Client Keys). The DSN ends up in every page anyway. `components/Sentry.astro` queues errors from first paint and loads the SDK (`lib/sentry.ts`, about 50 KB on the wire) with `import()` only once the page has settled: on the first error, or at an idle moment 10 s after `load`. That keeps it out of the script budget and out of Lighthouse's load window (#136); the SDK then reports the queued errors and the page-load trace from the browser's buffered timings. Traces: every one on previews, one in ten in production. No Session Replay.
- **Readable production stack traces:** the repository **secret** **`SENTRY_AUTH_TOKEN`**, an organization token (sentry.io › Settings › Developer Settings › Organization Tokens, which carry the `org:ci` scope). With it and the DSN variable set, `deploy.yml` builds hidden source maps (`SENTRY_SOURCEMAPS=1`, `astro.config.mjs`), uploads them to `caltrip-frontend` with the Sentry CLI, and deletes them before the Pages upload. Without it the build has no maps and production frames stay minified.
- **Live service:** `fly secrets set SENTRY_DSN=… --app caltrip-live --stage` with the DSN of `caltrip-live`. It applies on the next deploy.

`ALLOWED_ORIGINS` in `fly.toml` lets `https://caltrip.pages.dev` and every preview (`https://*.caltrip.pages.dev`) read the streams; add a custom domain there if the site gets one. Steps 1 to 3 were done on 2026-11-12/13.

## Design system

`packages/ui/src/tokens/tokens.json` is the single source of truth for colour, type, spacing, radius and shadow; `pnpm tokens` regenerates `tokens.css`. Components are React 18/19-compatible so the Design canvas (React 18) and the app (React 19) run the same code. `pnpm ds:build` produces `tools/design-system/dist/ds/project`, which `/design-sync` in Claude Code publishes to the Design System artifact as a read-only, code-synced system.

## Data honesty

Times come from the published GTFS schedule or the 511 real-time feed and say which. Illustrative values are labelled. Connecting agencies get dashed logo wells until they supply their marks.
