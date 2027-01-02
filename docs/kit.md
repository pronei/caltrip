# The kit

`packages/ui`, namespace `window.Caltrain`. **Each component's `README.md` is its spec**: anatomy, props, states, tokens, when not to use it. Its props are typed in `Name.tsx`. This file holds what they share. Voice, colour, type and the motion table are in `packages/ui/BRAND.md`; system and traffic colours in `packages/ui/README.md`.

## Shape of a component

- `src/components/<Name>/`: `Name.tsx`, `Name.module.css`, `README.md`, `preview.html` with the `@dsCard` marker, and an export in `src/index.ts`.
- `--ct-*` tokens only, no raw hex. React 18 and 19 compatible. Real elements. A reduced-motion twin for any motion.
- Text on a `signal` fill uses `on-signal`, never `#fff` (about 3:1 on the dark theme's red).
- Dark tokens apply to any `[data-theme="dark"]` subtree as well as `:root`; the dark previews rely on it.
- **Import by name from `@caltrip/ui`.** `apps/web/kit-imports.mjs` rewrites named imports to component modules so a page carries only its components' CSS. `import *`, a default or side-effect import, or `import()` of the barrel stops the build.

## Components

| group | components |
| --- | --- |
| Actions | Button, Checkbox, Chip (a line's chip, a filter, or a system's with a mark, a detail and a chevron), RemindButton (and RemindNote), Toggle |
| Trains | DepartureRow, Legend, SavedTrip (Now's hero), ServiceBadge, TrackPill, TrainChip |
| Time | Cadence (and CadenceKey), DayPart, DelayTag, StopsDisclosure, TimeDisplay, Timetable |
| Content | AlertCard, ConnectionCard, EmptyState, HeritageLine, LogoWell, StatusStrip |
| Navigation | Search (and its bar, with a status and one more control), SegmentedControl (tabs or links), StationPicker, SystemPicker, TabBar |
| Overlays | Dialog, Sheet |
| Feedback | InfoTip, OfflineBanner, Toast |
| Map | Compass, ConnectionMark, LineStrip (and LineStripKey), MarkKey, PlatformPlan, ScaleBar, SystemCard (and `useSystemCards`), SystemRow, SystemTile, TrainMark, TrainMarker |
| Foundations | Icon, LiveMark, Provenance, RouteMark, Skeleton, Sources (and SourcesLabel), SourcesCard; LiveDot is deprecated and used by nothing |

The `@dsCard` groups are the first column. The route mark, a hairline with 31 ticks, is the only ornament.

Rules that cross components:

- Red (`signal`) means Express, the primary action and the now line. It never means error, and a destructive action is never red.
- Links are ink with an underline; one that stands alone as an action takes `ct-more` (`src/base.css`). Capitals are the badge's and the PlatformPlan's. `packages/ui/test/style-rules.test.ts` holds both, in the kit and the app.
- The live mark says its state by shape, never by colour alone, and always has its words beside it. Where a block has a Sources, Provenance has no `source`: the age and publisher are the card's.
- InfoTip and Sources open and close alike, from one hook (`src/lib/popover.ts`).
- LogoWell holds an abbreviation; never draw an agency's logo in code. The vehicle icons (`KIND_ICON`) are original drawings.
- A Sheet with `scrim` is modal at any side: the page behind is covered, inert and still. Without it only `full` is modal. `size="wide"` makes the side panel 480px.
- A Sheet's own Escape works only while focus is inside it, so one press can't close several; over a `scrim` it works wherever focus is, since nothing else can be reached. The map's sheet is lowered by the page ([`map/trains.md`](map/trains.md) › Escape).
- RemindButton never changes width as its words change, and its time swaps at once: nothing beside it moves. SavedTrip takes it through `remind`; `onRemind` and `reminded` are deprecated.
- `Toggle hideLabel` and a colour-only swatch are allowed only where something beside them already names them on screen.
- `docs/facts.md` rules what HeritageLine may say.

## Motion

The verbs, lengths and travel are in `CLAUDE.md` › Component rules and `BRAND.md` › Motion. Values: `packages/ui/src/tokens/motion.json` (`pnpm tokens` writes `--ct-ease-*`, `--ct-dur-*`, `--ct-travel-*`). Keyframes: `packages/ui/src/components/motion.css`.

- Lengths follow distance: `brake(px) = clamp(180, 120 + 14 × √px, 640)` ms. Depart is 0.75 × its Arrive.
- **Rest** (150 ms, `--ct-dur-rest`) is the wait before something shown on hover appears (the train card, the pane button's name), not a motion.
- A move interrupted by new data continues from where it is. Every pulse and minute change runs on one clock. Several keyed parts can carry at once.

**Runtime** (`packages/ui/src/lib/motion/`, no dependencies, safe on the server):

| export | does |
| --- | --- |
| `EASE`, `DUR`, `TRAVEL`, `easing`, `cubicBezier`, `curveFn` | the values and curves |
| `reducedMotion()` | read at call time |
| `brake(px)`, `brakeZoom(levels)` | lengths in ms |
| `move(el, to, opts)` | Web Animations; continues from where the element is |
| `carry(el, key, quiet?)` | FLIP from where the key was last seen; give the list `position: relative`; `quiet` records only |
| `useShunt(next, keysOf)`, `shuntPlan(before, after)` | how a list narrows: holds the old list while its leavers Depart, then the new one with its newcomers; the page Carries the rest |
| `beat(root)` | phase-locks looping animations to the document timeline |
| `onMinute(fn)` | one shared wall-clock minute timer |
| `tick("land" \| "change")` | haptics, after a gesture, never under reduced motion |
| `useCarry`, `CarryItem`, `usePresence`, `useRoll` | React hooks for carrying, leaving surfaces and rolling figures |

Classes: `ct-arrive`, `ct-arrive-solid` (travel without fading, for figures), `ct-depart`, `ct-fade`, `ct-draw`, `ct-signal`, `ct-signal-run` (LiveMark's rails), `ct-signal-once` (one ring, then gone), `ct-swing` (a bell let go, braking to rest), `ct-shimmer`, `ct-stagger`.

## Done, per component

- The README's first sentence is its summary; it names the tokens used and when not to use it.
- `preview.html` shows every variant and a dark instance.
- Every control works from the keyboard with a visible focus ring (`--ct-link`, 3px). Axe is clean on the preview in both themes.
- `pnpm build`, `pnpm check` and `pnpm ds:build` pass.
