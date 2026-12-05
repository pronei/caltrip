# Handoff — `small-fixes` thread

Five small issues from the November QA pass and WP15/WP16, one commit each, in the order the brief gave: #184, #163, #191, #130, #140. Every bug was confirmed on `main` before it was fixed; none had gone away.

## Shipped

| Issue | Commit | What | Where | Fails on `main` |
|---|---|---|---|---|
| #184 | `qa:browser: open dist/404.html as /404` | The route check and the script's own server share one resolver (`fileFor`), so `/404` is `dist/404.html` in both. | `apps/web/scripts/qa-browser.mjs`, test `apps/web/e2e/qa-browser.spec.ts` | yes: "not in dist/" |
| #163 | `once: scan inline <style> blocks…` | `once.mjs` also reads each page's `<style>` blocks for a rule that hides `.site-header` / `.site-footer` (same print-only exemption). | `apps/web/scripts/once.mjs`, `apps/web/test/once.test.ts` | yes: a copy of the real `dist/` with `.site-header{display:none}` injected into `index.html` passed `once.mjs` (9 inline `<style>` tags on Now) |
| #191 | `Now: line-at-a-glance key…` | The InfoTip says 511 reports positions "every minute or so, and sometimes less often". Comment and `docs/screens.md` updated. | `apps/web/src/islands/NowDeskIsland.tsx`, test `apps/web/test/glance-tip.test.ts` | yes: the old sentence renders |
| #130 | `Phones: keyboard focus scrolls clear…` | `scroll-padding-bottom` on `html` below 960px: bar height + 1px + `env(safe-area-inset-bottom)` + 4px for the focus ring. | `apps/web/src/styles/app.css`, test `apps/web/e2e/focus-tabbar.spec.ts` | yes, on 3 of the 6 routes (below) |
| #140 | `Offline: the worker keeps the chunks…` | The worker follows the dependency lists in the chunks it keeps, from the page's hand-off and at install. | `apps/web/src/pages/sw.js.ts`, test `apps/web/e2e/offline-first-visit.spec.ts` | yes, 4 of 4 runs and both cases |

Docs edited to match: `docs/screens.md` (Now › the line at a glance; Shell; the service worker paragraph).

### Screenshots

Taken with headless Playwright against the built site (the devbox has no desktop browser); in this folder, `docs/handoff/small-fixes/`.

- #130: `focus-belmont-390-{light,dark}-{before,after}.png`. `/stations/` at 390×844, Belmont focused by Tab. Before: Belmont at y 800–844 under the bar (771–844), nothing of it visible. After: y 406–450, ring visible.
- #184: `404-{390,1440}-{light,dark}.png`, from `pnpm qa:browser --routes /404` (axe clean in all four). Before there is no picture: the script printed "not in dist/".
- #191: `glance-tip-1440-{before,after}.png`, the open InfoTip on Now at 1440.
- #140: `offline-now-390-{before,after}.png`. Before: "Can't load the timetable for San Francisco → Palo Alto. You seem to be offline.", the issue's exact failure. After: Now opens from what the first visit kept. (The two differ in nothing but the worker; the slow install and late chunk are recreated as in the test.)

## Deviations from the brief and the issues

- **#191 does not use `reportInterval`.** Now holds the `vehicles` view, which carries no interval (only `network` has `everySeconds`), and the brief says not to open a stream for one sentence. `reportInterval(undefined)` returns "about every minute", the very claim being fixed, so the sentence uses wording true for any key count instead. Nothing reads an interval, so nothing needs to follow WP23's (#204) change to the interval fields. The Provenance line next to the sentence has the same defect through `positionsNote`'s default; it lives in `lib/positions.ts`, so it is #219.
- **#140's cause is not the one the issue suspected.** A service worker outlives the page, so a navigation does not lose the `message` handler's `waitUntil` work. What fails: a late chunk (Now's `hero.*.js`, imported after hydration) that the page requested before the worker took control and that finished after the page's first `caltrip-keep` was in no list but the second, which `setTimeout` sends 4 s later, and a rider who left sooner never sent it. The fix is in the worker (the only path owned), not in `Base.astro`: Vite writes every chunk a dynamic import needs into the importing chunk (`__vite__mapDeps`), so the worker follows those names. The reply-before-saying-saved idea would have needed `Base.astro`.
- **#140 reproduction is staged.** The race is a few milliseconds on localhost (a run in ten, as in the issue: before pinning the order it failed once in three runs). The test pins it: the worker's install fetch takes 400 ms, so the page is uncontrolled when it requests the late chunks, and they take 1.5 s, so they finish after the first hand-off; then it leaves at once and goes offline. With the order pinned it fails on `main`'s worker every time (4 of 4, plus the second case) and passes with the fix (3 of 3 runs, both cases). It shows the mechanism and the fix; it does not show how often a real device hits it.
- **#130's Plan and San José routes did not reproduce a fully hidden control.** At the test clock the last Plan row that reaches the bar is 90px tall with its top 17px above it (754–844 against a bar from 771), so it is partly covered, not fully. The sweep fails on `main` for `/stations/` (Hillsdale, Belmont, Sunnyvale, Morgan Hill, San Martin), `/stations/?q=stanford` and `/stations/palo-alto/`; `/plan/`, `/plan/?from=palo-alto` and `/stations/san-jose-diridon/` pass on `main` and stay as guards. After the fix no focused control on any of the six routes touches the bar at all (checked once with a stricter probe, "no overlap at all"; the test keeps the WCAG criterion, "not entirely hidden").
- **#130's sweep reads the bar from `nav.tabbar`** and tabs a hydrated page (it scrolls the page once first, so islands that hydrate on view don't change the height under the sweep).

## Stubbed or deferred

Nothing.

## Known bugs and rough edges

- The Provenance line on Now (`positionsNote` without an interval) still says "about every minute" with one key: #219.
- `qa:browser` on a build made with `PUBLIC_LIVE_URL=http://live.test` (the e2e build) logs one `ERR_NAME_NOT_RESOLVED` console error per page: that host is answered only by the e2e tests. Not a defect of the pages; CI builds `qa:browser`'s input from the same e2e build, where it is already counted as a console error, not a failure.
- On a phone, `scroll-padding-bottom` is on every page, including `/map/`, which has no tab bar and no scrolling document; it changes nothing there.

## Noticed outside scope

- #219 (above).
- `docs/handoff/live-systems.md` still lists `NowDeskIsland.tsx:155` as an open leftover for #191; this PR closes it. That file is another package's, so it was left as written.
- `docs/screens.md` says the body padding is "below 960px", but `body { padding-bottom … }` in `app.css` has no media query. Not touched.

## Verified

- `pnpm build && pnpm check` green: type check 0 errors, 404 unit tests, icons, honest, once, motion-css, script-size (largest page 62.6 KB gzip, under 70).
- `pnpm --filter @caltrip/web e2e` on the e2e build (`PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test`): 128 passed, including the 10 new ones (2 + 6 + 2); the 4 new unit tests (once, glance tip) ran under `pnpm check`.
- `pnpm qa:browser --routes /404` at both sizes in both themes: axe (WCAG 2.2 A/AA) clean, Archivo loaded.
- Each new test was run against `main`'s version of the file it covers and failed; see the table.
