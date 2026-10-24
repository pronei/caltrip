# Caltrip

Caltrip is an unofficial rethink of caltrain.com: HTML first, live where it matters, built for the people who ride the line every day. This system is kept in code (`packages/ui`) and published read-only; change it in the repository and sync again.

## Voice

Plain, specific, calm. A time is a time ("6:20 PM", never "around 6:20"). Delays are stated as minutes and as what they mean for the rider. No exclamation marks, no marketing adjectives. Trains don't bounce, and neither does the copy.

## Colour

Two themes, **Daylight** and **Railroad Earth**, switched by the system setting. The ground is `canvas` (warm paper) with `surface` for cards. Text uses `ink`, `ink-2`, `ink-3`; every pair clears 4.5:1 on its own ground.

`signal` is Caltrain red and does exactly three jobs: Express service, the primary action, and the now line. It never means error. `limited`/`limited-ink` is the teal pair for Limited service; Local is `surface` with a `local-ring`. Status is `good` (paired with a check icon), `late`/`late-ink` for minor delays, `sand`/`sand-ink` for changed tracks. Colour is never the only signal: a word or glyph always travels with it.

## Type

**Archivo** for everything read (`sans`), **Overpass Mono** for everything scanned (`mono`: times, train numbers, tracks, fares) with tabular figures so columns align. Styles are the `.ct-text-*` classes in `tokens.css`; the hero time is `time-hero`, labels are `label` (12px, letter-spaced, uppercase).

## Space, shape, motion

Spacing steps are 4-based (`space-1` … `space-10`); every tappable thing is at least `target` (44px). Radii grow with the object: `radius-badge` 6, `radius-control` 14, `radius-card` 18, `radius-hero` 22. Motion has four named easings in `tokens.css`: Doors (220ms, settles, never overshoots) for sheets and disclosures, Glide for map positions between updates, Roll (180ms) for small UI, Signal (1.6s) for the live pulse. Everything has a reduced-motion twin.

## The route mark

The only ornament: a hairline with 31 ticks, one per station between San Francisco and Gilroy. It appears as a divider, a progress line and the empty state, drawn from `hairline` and `ink`.

## Data honesty

Every time shown comes from the published schedule or the live feed and says which. Delays, tracks and connecting-agency times are labelled when illustrative. No agency's logo is reproduced: connection cards carry a dashed logo well until the agency supplies its mark. Caltrip is not affiliated with Caltrain.
