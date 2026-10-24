# Caltrip — notes for agents working in this repo

Unofficial rethink of caltrain.com. Not affiliated with Caltrain; never add Caltrain's or any agency's logo or wordmark — connection cards use dashed logo wells, the Caltrip mark is original.

## Runtime and commands

- Node **26** (`.nvmrc`), pnpm **10.28.0** via `corepack enable` (pinned in `package.json#packageManager`). Astro 7 refuses Node below 22.23; don't downgrade.
- Install: `pnpm install --frozen-lockfile` (this is the devbox startup step; it finishes in under a minute).
- App entrypoint (long-running, not a startup step): `pnpm dev` → http://localhost:4321 (Astro, `--host`).
- Verify: `pnpm build` (tokens → app → design-system files) and `pnpm check`.
- Secrets only in `apps/web/.env` (see `.env.example`), provided through boxes.dev Project settings → Environment files. Never paste keys into chat or commit them. Without `TRANSIT_511_API_KEY` the app runs on fixtures.
- Never commit `dist/`, `.astro/` or `node_modules/`.
- Accessibility checks use `@axe-core/playwright` (free); no Deque account is needed.
- PRs target `main`. Don't stack PRs on another thread's branch.

## Layout

- `apps/web` — Astro 7 + React 19 islands, static output. HTML first: islands hydrate on view, no client router, under 70 KB of script per page.
- `packages/ui` — the design system. `src/tokens/tokens.json` is the only source of truth for colour, type, spacing, radius, shadow; `pnpm tokens` regenerates `tokens.css` (never edit it by hand). Components live in `src/components/<Name>/` with `Name.tsx`, `Name.module.css`, `README.md` (first sentence = summary) and `preview.html` (line 1 is a `<!-- @dsCard group="…" height=N -->` marker; it mounts `window.Caltrain.<Name>`).
- `tools/design-system` — `pnpm ds:build` produces `dist/ds/project/**` in the Design System artifact format; `/design-sync` publishes it. The published system is read-only (`"editing": "code"`): change things here, then sync again.
- `services/live` — reserved for the Go GTFS-Realtime ingest + SSE API.

## Component rules

- React 18 **and** 19 compatible: the Design canvas mounts the bundle on React 18. No `use()`, `useActionState`, `useOptimistic`, ref-as-prop, `<form action>`.
- Real elements: `<button>`, `<a href>`, `<input>` + `<label>`; `aria-label` on icon-only controls; hidden text via `.ct-sr` (bundled with the components). Touch targets ≥ 44px (`--ct-target`).
- Colour never carries meaning alone: a word or glyph travels with it. Text contrast ≥ 4.5:1 on its ground in both themes.
- Motion: Doors (220ms, settles), Glide (map positions), Roll (180ms, small UI), Signal (1.6s pulse). Nothing bounces; every animation has a reduced-motion twin.
- Numbers people scan (times, train numbers, tracks, fares) use `--ct-font-mono` with tabular figures; everything read uses `--ct-font-sans`.

## Shipping a task

- One task per thread, on its own devbox, on a branch from `main` (`thread/<name>`, `fix/<name>`, `docs/<name>`).
- Before opening a PR: `pnpm build && pnpm check` green; for UI changes also axe at 390 and 1440 wide in both themes.
- Open the PR with `gh pr create --base main`. Say in the description what changed, how you verified it, and what is illustrative.
- boxes.dev PR follow-ups send the thread a message when checks fail, reviews arrive or the branch conflicts with `main`. Fix on the same branch and push; don't open a new PR.
- Don't merge. The owner merges. The serving devbox runs `tools/serve-main/serve-main.sh`, which pulls `main` and restarts `pnpm dev` within a minute, so there is no deploy step. Don't do task work or start another `pnpm dev` on that box.

## Data honesty

Every time shown comes from the published GTFS schedule or the 511 real-time feed and says which. Illustrative values (delays, tracks, connecting-agency times in fixtures) are labelled as such. Do not invent timetable data.
