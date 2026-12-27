# Caltrip — notes for Gemini 4 Argon working in this repo

This file is for Gemini 4 Argon. It carries the same rules as `CLAUDE.md`. When the two disagree, `CLAUDE.md` wins, and you should fix this file in the same PR. When a thread prompt in `docs/threads.md` says "Read CLAUDE.md", read this file instead; the rules are the same.

Unofficial rethink of caltrain.com. Not affiliated with Caltrain; never add Caltrain's or any agency's logo or wordmark — connection cards use dashed logo wells, the Caltrip mark is original.

## Runtime and commands

- Node **26** (`.nvmrc`), pnpm **10.28.0** via `corepack enable` (pinned in `package.json#packageManager`). Astro 7 refuses Node below 22.23; don't downgrade.
- Install: `pnpm install --frozen-lockfile` (this is the devbox startup step; it finishes in under a minute).
- App entrypoint (long-running, not a startup step): `pnpm dev` → http://localhost:4321 (Astro, `--host`). Run it in the background; don't block your session waiting for it to exit.
- After each change: `pnpm verify:quick` (build, `pnpm check`, `pnpm qa:browser`; `--routes /plan/,/map/` picks its pages). Before a PR: `pnpm verify` (the same with `--no-js`, then the `@core` browser tests); that is "green". Both stop at the first failure and print it; `--skip-build` reuses `dist/`. No command here needs an environment variable or a `cd`. Quote failures as they are printed.
- One secret is on the devbox. boxes.dev writes `apps/web/.env` with a 511 key kept for devboxes (`TRANSIT_511_API_KEY`; production never uses it) and `PMTILES_URL`, and loads neither into the shell. Only the data scripts read the key (`pnpm --filter @caltrip/data gtfs` and the `tools/map` builders), one or two requests a run, and every devbox shares its 60 an hour: don't loop them, don't export the key or start `pnpm live:dev` or `services/live/scripts/record.sh` with it, and never print it. The app never reads it, and the live service replays recorded data.
- With `PMTILES_URL` (every devbox build has it) the map reads the production tiles on R2, whose CORS allows `http://localhost:4321` and the Pages origins; `pnpm qa:browser` fetches them itself for its own port. Without it, and in `pnpm build:e2e`, the map uses the committed dev tiles.
- Every other credential lives in GitHub (Actions secrets and variables), Cloudflare and Fly.io, never on the box or in the repo. Anything that needs one (Pages deploy, R2 tile upload, Fly.io deploy, GTFS refresh) runs as a GitHub Actions workflow. Use the secret and variable names given in your issue; don't invent new ones, and never print a value.
- Live service: `pnpm live:dev` (Go, :8787, replay mode) and `pnpm live:test`. Both need Go on the PATH; if it is missing, see `services/live/README.md`.
- Never commit `dist/`, `.astro/` or `node_modules/`.
- `pnpm qa:browser`: each main route at 390×844 and 1440×900, light and dark; fails on axe (WCAG 2.2 A/AA), a missing Archivo, a script error or an unhydrated island. `--out docs/handoff/<package>` keeps the screenshots, `--at <ISO time>` fixes the clock.
- One spec: `pnpm build:e2e`, then `pnpm e2e map-free` (or `map-free:50`). CI runs the full suite. No Chromium: `pnpm --filter @caltrip/web exec playwright install chromium`.
- Don't trust a port. `astro dev` and `astro preview` move to the next free port when theirs is taken, and on a shared machine another checkout's server may be the one answering on 4321. Read the URL the server prints. `pnpm qa:browser` and `pnpm e2e` serve this checkout's build on a free port of their own.
- Check offline behaviour against a build (`pnpm --filter @caltrip/web preview`, at the URL it prints), not `pnpm dev`: the service worker can't keep the dev server's modules.
- PRs target `main`. Don't stack PRs on another thread's branch.

## Layout

- `apps/web` — Astro 7, static output. Islands are written for React and render through `preact/compat` (`docs/adr/0002-island-runtime.md`). HTML first: islands hydrate on view, no client router, first script at most 90 KB gzip on map pages and 45 KB on every other (`apps/web/scripts/script-size.mjs`).
- `packages/ui` — the design system. `src/tokens/tokens.json` is the only source of truth for colour, type, spacing, radius, shadow; `pnpm tokens` regenerates `tokens.css` (never edit it by hand). Components live in `src/components/<Name>/` with `Name.tsx`, `Name.module.css`, `README.md` (first sentence = summary) and `preview.html` (line 1 is a `<!-- @dsCard group="…" height=N -->` marker; it mounts `window.Caltrain.<Name>`).
- `tools/design-system` — `pnpm ds:build` produces `dist/ds/project/**` in the Design System artifact format. The published system is read-only (`"editing": "code"`): change things here, then sync again.
- `packages/data` — `@caltrip/data`: types, the schedule generated from the 511 GTFS (`generated/caltrain.json`, refreshed weekly by a workflow), queries, the labelled fixture scenario, and the browser client for the live service (`src/live`). The schedule JSON never goes into an island bundle.
- `services/live` — the Go GTFS-Realtime ingest and SSE API. Exactly one instance may run in production. 511 allows 60 requests an hour per key; the service may use several **authorized** keys (`TRANSIT_511_API_KEYS`) in plain round-robin, each kept within its own 60/hr limit. Never disguise traffic between keys (no randomized bursts or per-key header changes) or exceed a key's limit to get around the quota; if more throughput is needed, ask 511 for it.
- `docs/roadmap.md` — the current plan. Each work package has a brief in `docs/roadmap/` and a GitHub issue created from it.

## Publishing the design system

Publishing uses `/design-sync`, a Claude Code command that publishes through the Artifact tool. Only Claude Code sessions in the Claude desktop app have that tool: a devbox thread doesn't, whatever it signs in with, and Gemini 4 Argon can't run it. If your task ends with a publish step, run `pnpm ds:build`, check that `tools/design-system/dist/ds` is complete, and say in the PR description that `/design-sync` still has to run from the Claude desktop app. Don't try to recreate the publish by hand.

## Component rules

- React 18 **and** 19 compatible: the Design canvas mounts the bundle on React 18. No `use()`, `useActionState`, `useOptimistic`, ref-as-prop, `<form action>`.
- Real elements: `<button>`, `<a href>`, `<input>` + `<label>`; `aria-label` on icon-only controls; hidden text via `.ct-sr` (bundled with the components). Touch targets ≥ 44px (`--ct-target`).
- Colour never carries meaning alone: a word or glyph travels with it. Text contrast ≥ 4.5:1 on its ground in both themes.
- Motion: the verbs are Arrive (entering, brakes to a stop), Depart (leaving, slow off the mark), Glide (between two places), Roll (180ms, small changes and colour), Signal (1.6s pulse) and Carry (parts travelling to their place); Doors is Arrive in and Depart out for surfaces, and length follows distance (`brake`). Figures (times, train numbers, tracks, delay minutes) never fade: they swap at once and travel at most 8px. Nothing bounces, and nothing loops except the Signal pulse and the Skeleton's loading shimmer; every animation has a reduced-motion twin. Values live in `packages/ui/src/tokens/motion.json`, keyframes in `packages/ui/src/components/motion.css`.
- Numbers people scan (times, train numbers, tracks, fares) use `--ct-font-mono` with tabular figures; everything read uses `--ct-font-sans`.

## Data honesty

Every time shown comes from the published GTFS schedule or the 511 real-time feed and says which. Illustrative values (delays, tracks, connecting-agency times in fixtures) are labelled as such. Do not invent timetable data. If you don't have a real value, use a fixture and label it as illustrative.

## Shipping a work package

Your issue is your whole brief. Where it disagrees with `docs/threads.md` or `docs/README.md`, the issue and `docs/roadmap.md` win.

- One package per thread, on its own devbox, on one branch from `main`, ending in one PR to `main` (`gh pr create --base main`). Never stack PRs.
- A package is a vertical slice: it owns every layer it needs. A kit prop addition ships in the same PR as the screen that needs it, in its own commit, with the component's README and `preview.html` updated.
- Stay inside the paths your issue lists under "You own". For anything else, open an issue with the owning area's label.
- Commit per milestone, in the issue's order, so the PR reads in steps.
- Finish your own leftovers: anything inside your paths that takes under about an hour is done in this PR. Open an issue only for work in someone else's paths or work that needs the owner.
- Verify at the end: `pnpm verify` green (and `pnpm ds:build` if you touched the kit; `--routes` if the pages you changed aren't in `qa:browser`'s list).
- The PR description says what changed, how you verified it, what is illustrative, and which issues it closes. Fill in `.github/pull_request_template.md`. Add `docs/handoff/<package>.md` from `docs/handoff/TEMPLATE.md`, and edit the specs in `docs/` to match what you built.
- Every PR gets a Cloudflare Pages preview URL in a comment, a couple of minutes after the push. Wait for it with `gh pr checks <number> --watch` until `pages` passes, then open the URL from the comment, check your change there and tick the box in the PR. Lighthouse reports later in its own comment; a PR that changes nothing the site ships is marked skipped. A PR that changes only `docs/` and the root's Markdown runs none of `ci`, `deploy` and `coderabbit-findings` (their `paths-ignore`): it gets no checks, no preview and no CodeRabbit review, and needs none.
- Don't republish the Design System. The release check (WP6) does it once.
- A `workflow_dispatch` workflow (`gtfs-refresh`, `network-refresh`, `record-feeds`, `tiles`) can run only once it is on `main`, and Lighthouse always runs `main`'s copy of its workflow and `lighthouserc.cjs`. If your PR adds or changes one, say in the PR what the owner should run after merging.
- Claude Design canvases (claude.ai links in issues) don't open in a devbox's browser. Exported canvases are in `docs/design/<canvas>/`: a picture of every board, a README with the boards and the canvas's notes, and each board's markup in `source/`. If the one you need isn't there or is older than the issue, ask on the issue for an export (`docs/design/README.md`). Exporting needs the Artifact tool, which only Claude Code sessions in the Claude desktop app have; a devbox thread doesn't, whatever it signs in with.
- boxes.dev PR follow-ups (messages about failed checks, reviews and conflicts) only reach boxes.dev Codex and Claude threads, not Gemini sessions. So after opening or updating a PR, wait for CI with `gh pr checks --watch`, read feedback with `gh pr view --comments`, fix on the same branch and push. Don't open a new PR, and don't finish while checks are red.
- CodeRabbit reviews each PR automatically once, some minutes after it opens (`.coderabbit.yaml`). No follow-up tells you it has arrived, so after `pages` passes, wait for it in the same turn: it is in when `gh pr view <number> --json reviews` lists one by `coderabbitai`, or when CodeRabbit's summary comment on the PR says no actionable comments were generated. Give it up to 20 minutes from the PR's opening. Its findings are review threads on the diff, which `gh pr view --comments` doesn't show (read the PR's `reviewThreads` with `gh api graphql`), and the PR's `coderabbit-findings` status stays red while one has no answer. Check each finding against the code before you act on it. Fix the ones that hold on this branch, in their own commit; one in someone else's paths becomes an issue with the owning area's label. Push, then reply in every thread (the fixing commit, the issue, or why the code stands) and resolve it: GraphQL `addPullRequestReviewThreadReply` and `resolveReviewThread`, with thread ids from `reviewThreads`. The reply re-runs the status; resolving alone doesn't. Nitpicks in the review's own body are optional and not counted. If you pushed fixes, ask once for a review of them: a PR comment `@coderabbitai review`, which reviews only the commits since its last review. Wait for it the same way (a new review by `coderabbitai`, or the summary comment saying no actionable comments were generated in the recent review; up to 20 minutes from your comment), answer its findings the same way, and don't ask again: a third round is the owner's call. Don't mention `@coderabbitai` in a thread reply: it would answer, and its answer reopens the thread.
- Don't merge. The owner merges; `main` deploys to production on its own.
- If you are blocked on a decision that is the owner's, ask in a comment on your issue and carry on with the milestones that don't depend on it.
