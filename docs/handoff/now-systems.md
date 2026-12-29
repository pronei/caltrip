# Handoff — `now-systems` thread (WP35, #285)

## Shipped
- `packages/ui/src/components/SystemPicker/`: SystemPicker (chips or rows) and SystemTile, the vehicle on its tile.
- `apps/web/src/lib/system.ts`: addresses, facts in words, the region, the storage key.
- `apps/web/src/components/SystemStore.astro` (the stored choice) and `SystemBar.astro` (region, chips, the phone's button).
- `apps/web/src/islands/SystemSheetIsland.*`, with `SystemSheetOpen.tsx` as its lazy chunk, and `SystemLiveIsland.*`.
- `apps/web/src/pages/systems/[id].astro`: BART, VTA, Muni, ferries, regional rail.
- Now has the bar; Ride's "← Now" and the 404's "Now" say `?system=caltrain`.
- Spec: `docs/screens/systems.md`. Tests: `apps/web/e2e/systems.spec.ts`, `lib/system.test.ts`, `SystemSheetIsland.test.tsx`, `packages/ui/test/systempicker.test.tsx`.

## Beside the boards (`docs/design/now-systems/`)
| board | built |
| --- | --- |
| 1, desktop: the region line and chips only (the wide card is WP34's) | [`home-1440-light`](now-systems/home-1440-light.png), [dark](now-systems/home-1440-dark.png) |
| 3, phone: the button only | [`home-390-light`](now-systems/home-390-light.png), [dark](now-systems/home-390-dark.png) |
| 4, the sheet | [`sheet-390-light`](now-systems/sheet-390-light.png), [dark](now-systems/sheet-390-dark.png) |
| not drawn: a system's page | [`systems-bart-1440-light`](now-systems/systems-bart-1440-light.png), [`systems-bart-390-light`](now-systems/systems-bart-390-light.png), [`systems-ferry-1440-dark`](now-systems/systems-ferry-1440-dark.png) |

The pictures have no live service, so the live line reads "Live data hasn't reached the page yet".

## First script (gzip KB, limit 45)
`/` 41.7 → 43.3. Each `/systems/<id>/` 22.1.

## Deviations from the spec
- **A hash keeps the rider on `/` too.** The plan named only the query. A tapped reminder opens `/#rang=<id>`, about a Caltrain train, and would have landed on BART's page. It stores Caltrain too, since the page then drops the hash.
- **The bar's Caltrain link is always `/?system=caltrain`.** `systemHref("caltrain", "caltrain")` is `/` as the plan pins it, but on `/?trip=none` with BART stored that link would have opened BART.
- **The live line holds two lines on a phone, not one**: "… · not current", said when the connection is lost, wraps at 390px.
- **The sheet is a lazy chunk.** In the first script it took `/` to 44.8 KB. If it can't load, the rows open under the button.
- **The button's name has no comma after the system** ("Caltrain Bay Area · 1 of 6 systems, choose a transit system"): axe wants the name to hold the visible words as they are (WCAG 2.5.3).
- **With a service that doesn't answer** the live line says "Live data hasn't reached the page yet", as the map does (#240). The plan's test had "No live data right now", which is what it says when the service answers without any.
- **SystemTile is exported too**: the button and the `h1` need the same tile.
- **Without script a phone also shows the region line**, since the button that names the region is hidden.

## Known bugs and rough edges
- A phone browser without the `scripting` media feature (Safari before 17) shows the chips and the button both, as `ct-nojs-only` already does elsewhere.
- Offline, a system's page never visited falls back to the timetable, so a rider with BART stored who opens `/` offline for the first time since gets `/timetable/`.
- "Caltrip has no departure times … for ferries yet" is the approved sentence. The map does say a quiet ferry's next sailing by the timetable; the sentence means this page has no board.
