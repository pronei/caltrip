# Handoff — `kit-refinements` thread (WP33, #283)

## Shipped
- **Type** (`packages/ui/src/tokens/tokens.json`): `display`, `title` and `heading` at 650, the first two at -0.02em; `label` in sentence case, 13px on 16px, 500. The 800s and capitals written by hand on titles and labels follow, in ten kit components and six app files.
- **Shadow and corner**: `shadow-card` is a 1px `border` ring and a 1px shadow; radii 10, 14, 18. The app's `.card` and its other card surfaces take it.
- **Links** (`packages/ui/src/base.css`): ink, underlined; `ct-more` for a link that stands alone. `link` is the focus ring's alone.
- **TabBar**: the current tab is ink with a 2px rule, the desktop tabs are words, and the Alerts count is the tab's own child (`data-alerts-count`), which `AlertsCount.astro` copies.
- **Tests**: `packages/ui/test/style-rules.test.ts` and `tabbar.test.tsx` (new), `tokens.test.ts`.

## Before and after
Tuesday, December 29, 2026, 5:20 PM, no live service, 1440 × 900 (`pnpm qa:browser --at 2026-12-29T17:20:00-08:00`). Times are the published timetable's.

| | Light, before | Light, after | Dark, before | Dark, after |
| --- | --- | --- | --- | --- |
| Now | ![](kit-refinements/now-light-before.png) | ![](kit-refinements/now-light-after.png) | ![](kit-refinements/now-dark-before.png) | ![](kit-refinements/now-dark-after.png) |
| A station | ![](kit-refinements/station-light-before.png) | ![](kit-refinements/station-light-after.png) | ![](kit-refinements/station-dark-before.png) | ![](kit-refinements/station-dark-after.png) |
| Plan | ![](kit-refinements/plan-light-before.png) | ![](kit-refinements/plan-light-after.png) | ![](kit-refinements/plan-dark-before.png) | ![](kit-refinements/plan-dark-after.png) |
| The map's pane | ![](kit-refinements/map-light-before.png) | ![](kit-refinements/map-light-after.png) | ![](kit-refinements/map-dark-before.png) | ![](kit-refinements/map-dark-after.png) |

What floats, in the dark theme: [a train's card on the map](kit-refinements/float-train-card-dark.png), [an InfoTip over two cards](kit-refinements/float-infotip-dark.png). [The phone's bar](kit-refinements/now-phone-dark-after.png). [The Alerts count on the desktop tab](kit-refinements/tabs-count-light.png) (12 is a made-up count, sent to show the badge).

## Deviations from the spec
- **What floats keeps a 1px edge.** The plan had InfoTip, SourcesCard, the train card and the floating glance drop their rings for `shadow-sheet` alone. In the dark theme that shadow can't be seen, and an InfoTip lay flat on the card under it. They take `shadow-sheet` and a 1px ring in `border`, as StationPicker's popover already did. `BRAND.md` says so.
- **AlertCard, ConnectionCard, StatusStrip and the Skeleton's card** had a `hairline` border of their own. Their edge is now the same `border` ring as every card's; the PlatformPlan's banner lost its second ring.
- **`ct-more` is an inline block, not an inline flex.** The arrow follows the last word with a no-break space, so the rule under it is unbroken and a name that wraps keeps its arrow. Its target is still 44px.
- **`NOT_YET`** in `style-rules.test.ts` holds SavedTrip, LineStrip and SavedTripIsland only: Now's page and NowDeskIsland already pass.

- **One line of `StationBoardIsland.tsx`**: a station's alert notice is a card styled inline, so it takes `shadow-card` there.

## Stubbed or deferred
- SavedTripIsland's `.stripWait`, which holds the StatusStrip's place, still has the old `hairline` edge: WP34 (#284). Its height is the same, so nothing moves.
- "← Stations" and "← Now" are ink with an arrow and no underline: the arrow is the cue. The plan doesn't name them.
- SavedTrip still has its inset, its 800 title and "ALSO LEAVING" in capitals: WP34 (#284). LineStrip's own files are WP36's (#286).
- The Design System isn't republished: WP6 (#72).
