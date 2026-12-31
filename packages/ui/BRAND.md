# Caltrip

Caltrip is an unofficial rethink of caltrain.com: HTML first, live where it matters, built for the people who ride the line every day. This system is kept in code (`packages/ui`) and published read-only; change it in the repository and sync again.

## Voice

Plain, specific, calm. A time is a time ("6:20 PM", never "around 6:20"). Delays are stated as minutes and as what they mean for the rider. No exclamation marks, no marketing adjectives. Trains don't bounce, and neither does the copy.

## Colour

Two themes, **Daylight** and **Railroad Earth**, switched by the system setting. The ground is `canvas` (warm paper) with `surface` for cards. Text uses `ink`, `ink-2`, `ink-3`; every pair clears 4.5:1 on its own ground.

`signal` is Caltrain red and does exactly three jobs: Express service, the primary action, and the now line. It never means error, and it isn't the current tab, which is `ink` with a 2px rule. `limited`/`limited-ink` is the teal pair for Limited service; Local is `surface` with a `local-ring`. Status is `good` (paired with a check icon), `late`/`late-ink` for minor delays, `sand`/`sand-ink` for changed tracks. Colour is never the only signal: a word or glyph always travels with it.

Links are `ink`, and the underline says so. A link that stands alone as an action ("All departures at Palo Alto") takes the class `ct-more`: weight 600, a 1px rule in `border` and an arrow. Blue (`link`) is the focus ring and nothing's text.

## Type

**Archivo** for everything read (`sans`), **Overpass Mono** for everything scanned (`mono`: times, train numbers, tracks, fares) with tabular figures so columns align. Styles are the `.ct-text-*` classes in `tokens.css`; the hero time is `time-hero`, headings are 650, so the times stay the loudest thing on a card; labels are `label` (13px, 500, sentence case). Capitals are for the service badges and the words drawn on the PlatformPlan.

## Space and shape

Spacing steps are 4-based (`space-1` … `space-10`); every tappable thing is at least `target` (44px). Radii grow with the object: `radius-badge` 6, `radius-control` 10, `radius-card` 14, `radius-hero` 18. A card at rest is a 1px edge in `border` with a 1px shadow (`shadow-card`, which draws both, so a card needs no border of its own). What floats over other content takes `shadow-sheet` with a 1px edge in `border`: on a dark ground the shadow alone doesn't show. Motion has its own section below.

## Motion

Caltrip moves like the railway it describes: things pull out slowly and gather speed, and come in fast and brake to a clean stop. Motion is the link between states: when a rider moves from one train, page or map tier to the next, what they were looking at carries across so they never lose their place.

| Verb | Use | Curve | Length |
|---|---|---|---|
| **Arrive** | Anything entering or coming to rest | `cubic-bezier(0, 0, 0.2, 1)`: no ease-in, no overshoot | by braking distance; 220ms for a surface |
| **Depart** | Anything leaving | `cubic-bezier(0.4, 0, 1, 0.6)`: starts at rest, gathers speed | 0.75 × the matching Arrive (165ms for a surface) |
| **Glide** | Between two visible places (map markers, a list closing up, the now line) | `cubic-bezier(0.3, 0, 0.2, 1)` | by braking distance; 2s for map markers; 600ms for a line drawing in |
| **Roll** | A small change in place: a figure, a toggle, a hover, any colour | `cubic-bezier(0.4, 0, 0.2, 1)` | 180ms |
| **Signal** | The live pulse; nothing else loops except the Skeleton's loading shimmer | Arrive | 1.6s, on the one clock |
| **Carry** | Parts travelling to their place in the next state | Glide | by braking distance; 320ms between pages |
| **Doors** | The compound for surfaces (sheet, dialog, disclosure, toast) | Arrive in, Depart out | 220ms in, 165ms out |

Travel is 2px (hover), 8px (rows, figures, notices), 16px (toasts, dialogs) or 24px (sheets). Figures (times, train numbers, tracks, delay minutes) never fade and never show an in-between value: the new value is there from the first frame, travelling at most 8px.

- **Retargeting.** New data mid-move continues from where the element is, towards the latest target; it never snaps back or queues.
- **Braking distance.** Length follows travel: `clamp(180, 120 + 14 × √px, 640)` ms (40px 209ms, 200px 318ms, 600px 463ms); map snaps scale the same way with zoom levels (220 to 640ms).
- **One clock.** Every Signal pulse is phase-locked to the document timeline and every minute change fires from one shared timer, so things on screen beat together.
- **Multi-part carry.** Several keyed parts (the train chip, the station name, the rows of a list) travel at once to their places in the next state while the page stays usable.

**Haptics.** On Android Chrome only, after the rider has touched the page: a 10ms tick when a sheet or carry lands from their own tap, a double tick when their train's delay changes. Nothing depends on it.

**Reduced motion.** Positions change at once, a carry is instant, Signal stops, haptics are off, and pages change without a transition.

Values: `packages/ui/src/tokens/motion.json`. Keyframes: `packages/ui/src/components/motion.css`. Runtime: `packages/ui/src/lib/motion/`. The Motion card in the Design System shows each verb, the braking-distance rule, retargeting and the one clock, a carry, and the reduced-motion twin.

## The logo

Two crossing rings drawn as transit lines, with the wordmark across the crossing so the l and the T stand together on its axis. The full logo is for anywhere with room; below about 160px wide use the CT icon, which is the same drawing closed up. Files, colours and rules are in `assets/Logos/`; the Logo card plays the move between the two. The mark's colours are its own and are not tokens: `signal` keeps its three jobs. In running text the name is "Caltrip"; the capital T belongs to the logo.

## The route mark

The only ornament inside the interface: a hairline with 31 ticks, one per station between San Francisco and Gilroy. It appears as a divider, a progress line and the empty state, drawn from `hairline` and `ink`.

## Data honesty

Every time shown comes from the published schedule or the live feed and says which. Delays, tracks and connecting-agency times are labelled when illustrative. No agency's logo is reproduced: connection cards carry a dashed logo well until the agency supplies its mark. Caltrip is not affiliated with Caltrain.
