# Handoff — `hydration-cls` thread (#95)

Hydration no longer shifts the layout. Before, the HTML carried the whole day (or a one-line "Loading…"), and each island swapped in what's next, moving whatever came after it. Now what the HTML shows before hydration takes up the space of what replaces it, and what can't be sized starts below the first screen. Screenshots (with script, Wednesday 5:57 PM, after hydration): [`hydration-cls/`](hydration-cls/).

## Shipped
**Measured locally** with Lighthouse 12 (the mobile profile `lighthouserc.cjs` uses: Moto G Power, slow 4G, simulated) against `astro preview`:

| page | CLS before | CLS after | LCP before | LCP after |
| --- | --- | --- | --- | --- |
| `/timetable/` | 0.760 | 0.003 | 1.81 s | 1.65–1.95 s |
| `/plan/` | 0.276 | 0 | 1.51 s | 1.95–2.29 s (see Known bugs) |
| `/stations/san-jose-diridon/` | 0.252 | 0 | 1.51 s | 1.50 s |
| `/` | 0.078 | 0 | 2.28 s | 2.13–2.28 s |
| `/ride/526/` | 0.051 | 0.003 | 1.80 s | 1.81 s |
| `/stations/`, `/alerts/`, `/map/` | 0 | 0 | 1.50–1.66 s | 1.50–1.66 s |

Local LCP runs about 0.3–0.5 s slower than the production numbers in `docs/handoff/budgets.md`, for the same page. The PR's Lighthouse CI run on the preview is the number that counts. A layout-shift recorder (Playwright, 4× CPU slowdown, the page's clock set) found every page under 0.002 at 3 AM, 7:30 AM, 12:30 PM, 5:57 PM, 10:45 PM and 11:55 PM on a weekday and at noon and 11:30 PM on a Saturday, at 375×667, 390×844, 430×932 and 1440×900.

By cause:
- **The footer** (`/`, `/plan/`, `/timetable/`). `styles/app.css`: where script runs, `main.screen-tall` is at least `100svh`, so the footer starts below the first screen. `layouts/Base.astro` sets the class on every page except `/map`, which fills the screen and had no shift.
- **The station bar's "Show trains"** (`/plan/`, `/timetable/`, 44px). `components/StationBar.tsx`: the submit button is `ct-nojs-only`, hidden wherever script runs (`@media (scripting: enabled)` in `app.css`). It used to show until hydration and then go.
- **Timetable** (`islands/TimetableIsland.tsx`). The build's whole weekday stays until today's rows arrive. "Loading…" only shows for a pair whose rows aren't on screen, and a failed load keeps the rows it has. The two tables are keyed (`today`, `weekdays`), so today's replaces the weekday's instead of pulling its rows up from below the fold. The Today panel keeps `min-height: calc(100svh - 240px)`. The "Saved offline" status is 140px wide in every state: at 375px the header wrapped on "Saving for offline…" and unwrapped on "Saved offline".
- **Plan** (`islands/PlanIsland.tsx`, `pages/plan.astro`). The Cadence card's "Loading…" is 28px, the strip's height. The options' placeholder is 600px (five options are 630–690px, so the Provenance line and the footer start below a phone's first screen) with five Skeleton cards. The page preloads the default origin's `/schedule/<id>.json` through a new `head` slot in `Base.astro`.
- **Station** (`islands/StationBoardIsland.tsx`). On a phone the board fills the rest of the first screen before and after hydration (`.ct-first-screen` in `app.css`: the rule is there because one more rule in the island's CSS pushes the station page past Astro's 4 KB inline limit, which `scripts/motion-css.mjs` fails on). The direction tabs only point `aria-controls` at panels once the panels exist (axe flagged it before hydration; already so on `main`).
- **Ride** (`islands/RideIsland.tsx`). "Finding train 526…" sits in the three lines it becomes (label, stop name, time), and the time line is 22px, a TimeDisplay's height, even when it holds only text.
- **Now desk, 960px and up** (`islands/NowDeskIsland.tsx`). The board holds four DepartureRows' height (232px) and the glance two lines (160px) while they load. Not in Lighthouse's mobile run, but 0.075 at 1440×900 before.

## Stubbed or deferred
- Nothing.

## Deviations from the spec
- **Station bar before hydration** (`docs/screens.md` › Plan: "a GET form with a 'Show trains' button before hydration"). The button shows only without script. If script is on but the island never hydrates (its chunk fails to load), changing a select does nothing until a reload. The swap button was already inert until hydration.
- **Space under short content.** The Timetable's Today panel and the station board (phones) keep the rest of the first screen. On a quiet evening that's empty space under the table or board, before the Provenance line or "At the station". `docs/screens.md` says so.

`docs/screens.md` (Shell, Plan, Timetable, Station, The rider's clock) was edited to match.

## Known bugs and rough edges
- **Plan's LCP moves later.** On `main` the LCP element was the footer's HeritageLine, painted at first paint. The footer now starts below the first screen, so the LCP is the first option's tap-on text, which appears after hydration and the schedule fetch: 1.95–2.29 s locally against the 2.0 s budget. Making `lib/trips` a static import didn't move it. The preload took about 0.15 s off. Home has worked this way on `main` all along (its LCP is the tip card, 1.82 s in production). If the preview's Lighthouse run puts Plan over 2.0 s, the next lever is to render the first option closed, or to paint a larger element before hydration.
- The "Saved offline" width (140px) is measured in Archivo at 13px. A longer status string needs the number updated.

## Noticed outside scope
- None.
