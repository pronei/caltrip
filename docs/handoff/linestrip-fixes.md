# Handoff — `linestrip-fixes` thread

## Shipped
- **#162** `packages/ui/src/components/LineStrip/LineStrip.tsx`: a station's hover name is placed by its share of its own pointer cell, `(offset − a) / (b − a)`, instead of a `calc()` whose two `100%` meant the cell's width. The terminals' cells now reach `PAD` past the terminal, so their bubble sits `PAD` in. Reproduced on the built site first (`/` at 1440×900, hover San Martin): the cell spans x 1235–1271 and the bubble's centre was at 1207. After the fix the end-aligned bubble's right edge is at 1258.6, 10px past the station (1248.6), as `.bubbleEnd` intends. Pinned by `packages/ui/test/linestrip.test.tsx` for a sparse stretch (San Martin, 38.014%) and a dense one (Burlingame), plus the terminals.
- **#165** alerts now come first in the label order, so an alert's words win their place over a station's name. An alerted stop whose label still has no room carries the kit's `Icon` `alert` triangle on the line (drawn 12px, `late-ink` on `surface`); nothing new was drawn. Tests cover the order, the glyph on exactly the stops that lost their label, and no glyph without an alert. Reached only in the kit (`NowDeskIsland` passes no `alerts`).
- README, `docs/kit.md` and `preview.html` (a second, crowded strip with five illustrative alerts) updated; `pnpm ds:build` run, Design System not republished.

## Stubbed or deferred
None.

## Deviations from the spec
README and kit.md said the order was rider's stations, alerts, terminals, "Your trip"; it is now alerts first.

## Known bugs and rough edges
- The glyph is small (12px) on a dense stretch and can touch its neighbours' rings; the hidden list and the station link still say the alert in words.

## Verified
- `pnpm build && pnpm check`, `pnpm ds:build`, `pnpm qa:browser`.
- Preview mounted from `dist/ds/project` (`tokens.css`, `components/bundle.css`, `components/bundle.js`) with React 18.3.1 UMD, light and dark: `docs/handoff/linestrip-fixes/preview-light.png`, `preview-dark.png`. No console errors.
