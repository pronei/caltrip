# Handoff — `sentry-late-load` thread

Fixes the Lighthouse regression Sentry (#170) brought to every web page (#136). Delete once the specs carry what is still true.

## Shipped
- `apps/web/src/components/Sentry.astro`: the SDK (`lib/sentry.ts`, `_astro/sentry.*.js`, about 165 KB raw, 50 KB brotli) no longer loads on the first idle after `load` (about 575 ms on `/`, ahead of the islands' chunks). It loads on the first queued or later error (`error`, `unhandledrejection`), or at an idle moment 10 s after `load`, whichever comes first. Lighthouse stops recording a second or two after `load` once network and CPU are quiet, so a page that throws nothing is measured without the SDK.
- Unchanged: off without `PUBLIC_SENTRY_DSN`; the inline queue from first paint (`window.__ctSentryQueue`), which `start()` drains; `tracePropagationTargets: [LIVE_URL]`; every trace on previews, one in ten in production.
- `README.md` › Error monitoring and the comments in `Sentry.astro` and `lib/sentry.ts` say when the SDK loads.

## Stubbed or deferred
- The wider LCP margin the owner considered (#136) stays out: with the SDK out of the load window the numbers should be back near #171's (`/` about 2.0 s, 44.9 KB). Decide on the margin from this PR's Lighthouse comment.

## Deviations from the spec
- Trace propagation to `services/live` now covers requests made after the SDK starts. The first `/now` snapshots, fetched during load, go without `sentry-trace`/`baggage`; the probes after a dropped stream still carry them. EventSource never sent the headers.
- The page-load transaction starts at navigation (buffered timings) but ends at the first idle after the SDK starts, so its duration in Sentry is about 10 s longer than the load; LCP, FCP, CLS and TTFB on it are the load's own.

## Known bugs and rough edges
- An error in a tab closed within 10 s of `load` that the page did not throw before (none queued) is fine; one that was queued still triggers the import at once. A visitor who leaves in the first 10 s with no error sends no page-load trace.

## Noticed outside scope
- None.

## Follow-up (#182's Lighthouse run)
- #182's run had no Sentry request in any trace and every page's script at 70 KB or less, but LCP was still over on `/` (2.09 s), `/ride/526/` (2.07 s) and Diridon (2.04 s).
- One cause was Sentry's: `lib/sentry.ts` imported `LIVE_URL` from `lib/mode`, so Rollup gave `mode.ts` a chunk of its own. That added a request to every island's hydration, and LCP on `/` and `/ride/526/` is an element an island renders. `sentry.ts` now restates the one line instead of importing it.
- Not Sentry's: on Diridon the LCP element changed from the static `<h1>` (1.21 s on #171) to a `<span>` that an island renders, with the same requests apart from Sentry's. That points at live content on the station board, not script.
