# ADR 0002: Island runtime and the 70 KB script budget

- **Status:** accepted. The owner decided on 2026-11-10 (D2 in `docs/roadmap.md`): **stay on React** for now, and no page grows by more than 2 KB gzip against `main`. WP5 revisits the budget.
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

The WP1 PR records the per-page numbers after the stub swap, the late-night hero and the per-origin schedule fetch, against the `main` column above. See `docs/handoff/screens-whole.md` › Script per page.
