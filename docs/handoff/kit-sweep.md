# Handoff — `kit-sweep` thread (#82)

## Shipped
- `packages/ui/package.json`: `"sideEffects": ["**/*.css"]`. Component CSS still loads with each component, and the bundler can now drop component JavaScript that nothing uses.
- `apps/web/astro.config.mjs`: the `kitTreeShaking` Vite plugin is gone. Its output is byte-identical to the build with the plugin still in (compared with `pnpm --filter @caltrip/web size --json`).
- `packages/ui/src/components/Compass/`: the needle is the Compass's own SVG, a two-tone north arrow. The north half is long and solid `signal`; the south half is short and hollow with an `ink-3` edge. Contrast on `surface`: signal 4.88:1 light, 5.71:1 dark; ink-3 5.78:1 light, 5.93:1 dark. It still turns by `-bearing` with Doors and has no transition under reduced motion. `Icon name="north"` is unchanged; nothing else used it.
- Screenshots in `docs/handoff/kit-sweep/`: `preview.png` (bearings 40, 0, −90 and 135, light and dark, React 18.3 UMD); `map-<width>-<theme>.jpg`; `compass-390-<theme>-a.png` (turned 40°) and `-b.png` (after reset, north-up); `compass-1440-<theme>-a.png` (the Line tier is north-up at 1440).

## Stubbed or deferred
- None.

## Deviations from the spec
- The canvas board (LiveMapLine) was not compared. The artifact stays on Cloudflare's bot check from the devbox, so the issue's fallback (a two-tone needle with the north half in `signal`) was built instead.

## Known bugs and rough edges
- The `/map` pages and `/plan/` are 2 B gzip larger than on `main`. Their shared kit chunk is now named `Icon.*.js` instead of `src.*.js`, so each import path is one character longer. The code inside the chunk is the same.

## Noticed outside scope
- #83: the site header paints over the full-screen map on `main` (since #81) and catches clicks on the map's top bar and the Compass at 1440.
