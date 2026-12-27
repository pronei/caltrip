# ADR 0002: Island runtime and the 70 KB script budget

- **Status:** accepted, **superseded in part by WP5 (2026-11-15): islands render with Preact compat (option B)**, and the budget is 70 KB gzip per page, enforced by `pnpm check`. Until then the owner's decision of 2026-11-10 held (D2 in `docs/roadmap.md`): stay on React, and no page grows by more than 2 KB gzip against `main`. See "WP5: Preact compat" at the end.
- **Date:** 2026-11-12 (WP1, #67)
- **Measured with:** `apps/web/scripts/script-size.mjs`, on `main` @ `8441295` and again at the end of WP1.

## Context

`CLAUDE.md` sets the budget at **under 70 KB of script per page**. Pages are static HTML. Islands hydrate on view through `@astrojs/react`. Every island page loads the same React renderer chunk, and no page imports the schedule JSON.

How the numbers are counted: the script tool reads each built page. It adds up every module that an `<astro-island>` (`component-url`, `renderer-url`) or a `<script src>` loads before any lazy `import()`, plus the inline scripts (Astro's island loader). Each file is compressed at gzip level 9 and at brotli quality 11. **Framework** is everything the React renderer's entry reaches (react, react-dom, scheduler) plus the JSX runtime. **App** is the islands, the kit components they use, and the shared helpers.

## Measurements on `main` @ `8441295` (KB)

| page | islands | gzip total | framework | app | inline | brotli total |
| --- | --- | --- | --- | --- | --- | --- |
| `/` (Now) | 2 | 78.2 | 67.5 | 8.7 | 2.1 | 68.0 |
| `/plan` | 2 | 76.6 | 67.5 | 7.0 | 2.0 | 66.5 |
| `/timetable` | 1 | 76.5 | 67.5 | 7.0 | 2.0 | 66.4 |
| `/stations/san-jose-diridon` | 2 | 77.1 | 67.5 | 7.6 | 2.0 | 66.9 |
| `/stations/22nd-street` | 1 | 76.0 | 67.5 | 6.5 | 2.0 | 66.0 |
| `/stations` | 1 | 71.5 | 67.5 | 2.0 | 2.0 | 62.0 |
| `/ride/526` | 1 | 75.5 | 67.5 | 6.0 | 2.0 | 65.6 |
| `/alerts` | 0 | 0 | 0 | 0 | 0 | 0 |
| `/map` (before the lazy MapLibre chunk; WP2's) | 1 | 98.0 | 67.5 | 28.5 | 2.0 | 81.5 |

The framework alone is 67.5 KB gzip (58.5 KB brotli). That leaves 2.5 KB gzip for the island loader and all app code. Every island page is over the gzip budget because of React. Counted in brotli, which is what Cloudflare Pages serves to browsers that ask for it, every island page except `/map` is under 70 KB.

## Options

| option | framework on an island page | what it costs | verdict |
| --- | --- | --- | --- |
| **A. Stay on React 19** | 67.5 KB gzip | Nothing to change. Island pages stay 6–9 KB gzip over the budget, and under it in brotli | **chosen for now** (D2) |
| **B. Preact with `preact/compat` for islands** | about 12.5 KB gzip: preact 10.29 core 4.7 + hooks 1.5 + compat 4.0 + JSX runtime 1.0, plus the `@astrojs/preact` renderer (about 1). Measured from the published package files, not built here | A second renderer in `astro.config.mjs`, the islands aliased to compat, and the kit tested under compat as well as React 18 and 19. The Design canvas still mounts the kit on React 18, so the kit itself doesn't change. Risk: `useId`, `hidden` and event differences in compat. Every page saves about 55 KB gzip | The strongest option if the budget is held in gzip. WP5 should prototype it on one page |
| **C. Now hero as HTML with a tiny disclosure island** | 67.5 KB on every other island page | Only `/` gets lighter, and only if no other island runs on it. The StatusStrip and the saved-trip `localStorage` swap still need script | Doesn't solve the budget alone; worth doing together with B for the pages that need almost no script |
| **D. One shared React chunk** | 67.5 KB, cached once | Already the case: every page loads the same `client.*.js`. It helps the second page a rider opens, not the first | Already in place |

## Decision

A, stay on React. The owner's rule for WP1 to WP4 is that **no page grows by more than 2 KB gzip against `main`**. WP5 (#71) revisits the budget, with B as the first candidate. It also decides whether the budget is counted in gzip or brotli.

## After WP1

Measured at the end of WP1 (#67), against the `main` column above (KB gzip):

| page | `main` | WP1 | change | framework | app | inline | brotli | over 70 KB gzip by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` (Now) | 78.2 | 79.7 | +1.49 | 67.1 | 10.7 | 1.9 | 69.3 | 9.7 |
| `/plan` | 76.6 | 77.7 | +1.18 | 67.1 | 8.6 | 2.0 | 67.5 | 7.7 |
| `/timetable` | 76.5 | 78.3 | +1.82 | 67.1 | 9.2 | 2.0 | 68.1 | 8.3 |
| `/stations/san-jose-diridon` | 77.1 | 76.3 | −0.81 | 67.1 | 7.2 | 2.0 | 66.3 | 6.3 |
| `/stations/22nd-street` | 76.0 | 75.2 | −0.75 | 67.1 | 6.1 | 2.0 | 65.3 | 5.2 |
| `/stations` | 71.5 | 72.1 | +0.55 | 67.1 | 3.0 | 2.0 | 62.5 | 2.1 |
| `/ride/526` | 75.5 | 75.0 | −0.50 | 67.1 | 5.9 | 2.0 | 65.1 | 5.0 |
| `/alerts` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| `/map` (WP2's) | 98.0 | 96.7 | −1.31 | 67.1 | 27.6 | 2.0 | 80.3 | 26.7 |

Every page is within the 2 KB rule. What kept it there:

- **Kit tree-shaking.** `astro.config.mjs` marks the kit's component modules free of side effects. Without that, importing from the `@caltrip/ui` barrel put the whole kit (27.7 KB raw) into every island page, and the stub swap alone grew pages by up to 7 KB gzip. Tree-shaking drops unused components' script, not their CSS: Astro picks a page's stylesheets from its module graph before tree-shaking, and the barrel reaches every component, so every page carried the whole kit's CSS (11–12 render-blocking sheets and ~32 KB of inline styles, ~22 KB brotli). `apps/web/kit-imports.mjs`, a build-only Vite plugin, rewrites the app's named imports from the barrel to the modules that define them, so a page carries only its components' CSS (5–12 KB brotli; #256).
- **Lazy pair code.** Other station pairs and `?at=` moments load `lib/trips.ts` (1.8 KB gzip) or `lib/hero.ts` (0.8 KB) with `import()`, and only when needed. The cost is Vite's preload helper (0.8 KB gzip) in the initial script of Now, Plan and Timetable.
- **Fewer islands.** StatusStrip on Now and the Cadence on Plan are no longer islands of their own: the strip is static HTML, and the Cadence lives inside the Plan island.
- **A plain line for an empty Timetable panel** instead of EmptyState, which saves 0.7 KB on that page.

Every island page is still 5–10 KB gzip over 70 because of React, as D2 accepted. Counted in brotli, all of them except `/map` are under.

## WP5: Preact compat (option B)

WP5 (#71) measured `main` @ `d2c7dad`, after WP4's live client and WP7's motion. React was still 67.1 KB gzip on every island page, and every island page was 11 to 33 KB gzip over the budget. Brotli alone would not have got there either: `/` was 76.4 and `/map` 88.9. B was the only option that reached the budget, so WP5 built it.

**What changed.** `apps/web/astro.config.mjs` uses `@astrojs/preact` with `compat: true` in place of `@astrojs/react`. `react`, `react-dom`, `react-dom/client`, `react-dom/server` and both JSX runtimes are aliased to absolute paths inside the app's `preact` package. The absolute paths matter: `packages/ui` doesn't depend on Preact, and pnpm's strict layout would otherwise leave the kit's `react/jsx-runtime` unresolved. Preact, its hooks, compat and the JSX runtime build into one `preact` chunk, which every page shares. `@astrojs/react`, `react` and `react-dom` are gone from `apps/web`. `@types/react` stays, so the islands and the kit type-check against React's types.

**What did not change.** The kit is untouched. It still imports from `react`, its own tests (133) still run on React 19, and the Design canvas still mounts its bundle on React 18. The app's tests (vitest with Astro's Vite config) now run the islands on Preact, as shipped: the container renderer comes from `@astrojs/preact/container-renderer`, and `act` from `preact/test-utils`.

**The budget is counted in gzip,** the stricter of the two and the one `CLAUDE.md` names. `node scripts/script-size.mjs dist --max 70` runs in `pnpm check` and fails the build if any page's first script is over 70 KB gzip. A build with `PUBLIC_LIVE_URL` set, as the deploy's is, carries the live client and the header's alerts count, so it is the one that counts: CI's `build` job builds without it, and `apps/web/e2e/script-size.spec.ts` holds the same budget on the `e2e` job's build, which has `PUBLIC_LIVE_URL=http://live.test` (#263). Locally: `PUBLIC_LIVE_URL=http://live.test pnpm build && pnpm check`.

**Measured** on the WP5 branch (KB, `pnpm --filter @caltrip/web size`):

| page | `main` gzip | WP5 gzip | framework | app | inline | `main` brotli | WP5 brotli |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` (Now) | 87.5 | 27.7 | 8.5 | 16.1 | 3.1 | 76.4 | 24.9 |
| `/plan` | 81.5 | 21.9 | 8.5 | 10.3 | 3.1 | 70.9 | 19.6 |
| `/timetable` | 81.6 | 21.9 | 8.5 | 10.3 | 3.1 | 71.0 | 19.6 |
| `/stations/<id>` | 81.5 | 21.8 | 8.5 | 10.2 | 3.1 | 71.0 | 19.6 |
| `/stations` | 73.1 | 14.2 | 8.5 | 2.6 | 3.1 | 63.4 | 12.8 |
| `/ride/<n>` | 81.1 | 21.4 | 8.5 | 9.8 | 3.1 | 70.6 | 19.3 |
| `/alerts` | 1.2 | 1.2 | 0 | 0 | 1.2 | 1.0 | 1.0 |
| `/map/…` (before the lazy MapLibre chunk) | 102.9 | 43.1 | 8.5 | 31.5 | 3.1 | 88.9 | 37.5 |

"Framework" on `main` was React's renderer and the JSX runtime. On WP5 it is the `preact` chunk plus Astro's Preact client.

**The risks B named, checked.** Before and after builds were compared at 390×844 and 1440×900 in light and dark, with a fixed clock, on 11 routes. All 44 screenshots are pixel-identical. Clicking every button, checkbox, radio, tab and summary inside an island, 41 controls on 9 routes at both widths, gives the same URL, focus, ARIA state and island text as `main`. Typing into station search gives the same results. Against `pnpm live:dev`, Now, Ride, Station, Map, Alerts and Plan show the same live text as `main` under `astro dev`. `useId` output matches between server and client, because the screenshots and axe after hydration are unchanged. No console errors on either build.

**Rules for islands from here on.** Write them against React's API, as the kit is, and keep to what `preact/compat` supports. That already holds for the React 18 rule in `CLAUDE.md` (no `use()`, `useActionState`, `useOptimistic`, ref-as-prop or `<form action>`). Don't import from `preact` in `packages/ui`. An island may import from `preact` directly, but it then can't be moved into the kit.

## 2026-12-26: a limit per kind of page

The flat 70 KB no longer holds. The limit is 90 KB gzip for map pages and 45 KB for every other page, counted as before on a build with `PUBLIC_LIVE_URL` (`pnpm build:e2e`). At 70 KB, `/map/` (69.5 KB) had changes made to save a few hundred bytes, while Now (34.9 KB) could have doubled unseen. `scripts/script-size.mjs --check` holds the limits in `pnpm check`, and fails a page whose first script holds MapLibre or the schedule JSON.
