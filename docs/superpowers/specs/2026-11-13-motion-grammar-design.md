# Motion grammar: design

Date: 2026-11-13. Status: awaiting the owner's approval. Nothing here is built.

Lines marked **(owner)** are the owner's decisions, in their words or confirmed by them. Lines marked **(call)** were filled in by the author and are open to correction. Numeric values marked *start* are starting points to tune by eye during the build, inside the limits given.

## Intent

Caltrip's motion should feel like the railway it describes: things pull out slowly and gather speed, and come in fast and brake to a clean stop. Motion's job is to be the "vital link between systems": when a rider moves from one train to another, one page to another or one map tier to another, something they were looking at carries across, so they never lose their place. **(owner)**

Caltrip will later show BART, VTA and other agencies in one interface. There is one motion voice for all of them, and it is Caltrain's, as the oldest. No agency gets its own motion. **(owner)**

## Goals

- One grammar, written down once, that every component and screen uses: named verbs, curves, lengths, distances and four behavioural rules.
- Medium loudness **(owner)**: noticeable at the moments that matter, absent elsewhere. Scale AI's site is the reference for polish **(owner)**: one braking curve, three lengths, travel of 2 to 24px, colour changes kept separate and quick.
- The five moments, in priority order **(owner)**: nearing departure, delays, transfers, moving between pages, the map changing tier.
- A small hand-written runtime (approach B) that makes four rules possible **(owner)**: retargeting, braking distance, one clock, multi-part carry.
- Haptics on Android Chrome as an optional extra **(owner)**.
- The existing scattered keyframes and literals are replaced by the grammar; none are left duplicated.

## Non-goals

- Scroll-driven showpieces, smooth scrolling, GSAP, Lenis or any motion dependency.
- Haptics on iPhone (no supported API), sound, per-agency motion.
- New screens or new data. Adding BART or VTA service is out of scope; the grammar only has to not assume Caltrain.
- Republishing the Design System (the release check, WP6, does it once).

## Anti-goals

The work has failed, even if it runs, if any of these is true:

- A time, track or delay is harder or slower to read because it is moving. Figures (times, train numbers, tracks, delay minutes) are exempt from fading: they swap to the new value at once at full opacity, travel at most `travel-2` (8px) when they Arrive, and stay fully opaque while carried. Only decoration (strike line, background, connector, the surface round them) fades or travels further. **(call)**
- A value appears mid-animation that is not a real value. A time rolling from 6:20 to 6:27 shows 6:20, then 6:27, never 6:23.
- Motion is the only carrier of a meaning. Every state has its word or glyph, as now.
- Anything overshoots, bounces or loops, other than the Signal pulse.
- The page cannot be tapped or scrolled while in-page motion runs.
- Any island page grows by more than 3 KB gzip of script.

## Constraints

- Script: no island page grows by more than **3 KB gzip** in total **(owner, 2026-11-13: raised for this package from the 2 KB in roadmap decision D2 so that all four rules and haptics ship; update D2 to say so)**. That counts the runtime, its call sites, exit-animation logic and any inline script, measured against the commit the package branches from. Pages are already at 73.5 to 76 KB against 70; WP5 owns getting under 70 and must measure after this lands. Issues #77 and #80 (the kit declares no `sideEffects`) mean kit code can land in every page's shared chunk; the runtime must be importable without pulling in unused parts.
- React 18 and 19 compatible (the Design canvas mounts the bundle on React 18). No `use()`, ref-as-prop and so on.
- Static output, no client router. The runtime cannot span a page load; between pages the only mechanism is cross-document View Transitions.
- Every motion has a reduced-motion twin. Under `prefers-reduced-motion: reduce` position changes become instant, a carry becomes an opacity change of at most 180ms, Signal stops, haptics are off.
- Motion values never go into `tokens.json`: the Design System format has no motion family. They live in one file of their own, `packages/ui/src/tokens/motion.json`, which `build-tokens.mjs` turns into variables and the runtime reads, so CSS and script cannot disagree **(call, made while planning)**.
- Never draw an agency logo or wordmark. Data honesty rules apply to anything the motion shows.
- Browser floor for the runtime: the Web Animations API (`element.animate`, `document.timeline`), available in every browser Astro 7 targets. No polyfill.

## Approaches

| | A. CSS-first | B. Small runtime | C. Scale's stack |
|---|---|---|---|
| How | Variables, shared keyframes, data-attribute states, View Transitions for every carry | A, plus a hand-written helper on the Web Animations API | GSAP and Lenis |
| Script | about 0.5 KB | 2 to 3 KB | 45 KB or more |
| Gives up | Retargeting, measured lengths, a shared beat, a carry that keeps the page live | Nothing in scope; costs the whole growth allowance | The budget; smooth scroll hurts a utility app |

**Chosen: B, with all four rules (owner).** The five moments are driven by live data that can change mid-animation, which is what CSS alone cannot follow. C is out on budget.

## The grammar

### Verbs

| Verb | Use | Curve | Length |
|---|---|---|---|
| **Arrive** | Anything entering or coming to rest | `cubic-bezier(0, 0, .2, 1)` *start* (Scale's braking curve) | by braking distance |
| **Depart** | Anything leaving | `cubic-bezier(.4, 0, 1, .6)` *start* (slow off the mark, gathers speed) | 0.75 × the matching Arrive |
| **Glide** | Moving between two visible positions (map markers, a list closing up, progress) | `cubic-bezier(.3, 0, .2, 1)` (unchanged) | by braking distance; 2s for map markers (unchanged) |
| **Roll** | A small change in place: a digit, a toggle, a hover, a colour | `cubic-bezier(.4, 0, .2, 1)` (unchanged) | 180ms |
| **Signal** | The live pulse; the only loop | Arrive curve | 1.6s, on the one clock |
| **Carry** | One or more elements travelling to their place in the next state | Glide | by braking distance |

**Doors** stays as a name **(call)**: it is the compound a surface uses (sheet, dialog, disclosure, toast), Arrive on the way in and Depart on the way out. Surfaces today have no exit motion; they gain Depart. `--ct-ease-doors` and `--ct-dur-doors` remain as aliases so nothing outside this package breaks.

Limits on tuning: Arrive must have zero initial ease-in and no overshoot (y never above 1); Depart must start at zero velocity.

### Lengths and distances

- Variables: `--ct-dur-roll` 180ms, `--ct-dur-doors` 220ms, new `--ct-dur-stop` 320ms and `--ct-dur-run` 600ms *start*, `--ct-dur-signal` 1.6s. New `--ct-ease-arrive`, `--ct-ease-depart`.
- Travel: `--ct-travel-1` 2px (hover, tooltip), `-2` 8px (rows, notices), `-3` 16px (toasts), `-4` 24px (sheets). Entering elements fade from 0 over the first 60% of their length.
- Colour changes always use Roll, never the movement's curve.

### The four rules

1. **Retargeting.** When new data arrives while an element is moving, it continues from where it is towards the new target; it never snaps back and never queues. The latest target wins.
2. **Braking distance.** Length follows travel: `ms = clamp(180, 120 + 14 × √px, 640)` *start*. 40px is about 210ms, 400px is 400ms. Fixed lengths remain only for Roll and Signal. Map tier snaps use the same idea on zoom delta (640ms for five levels, as now, scaled down for fewer).
3. **One clock.** Every Signal pulse and every clock-driven change is phase-locked to `document.timeline`, so two pulses on screen beat together whenever they mounted. Minute changes fire from one shared timer aligned to the wall-clock minute, not one timer per component.
4. **Multi-part carry.** Several elements can carry at once, each keyed (`time`, `track`, `train`, `station`), by measuring before and after a React commit and animating the difference (FLIP). The page stays interactive throughout. Elements with no counterpart Arrive or Depart.

### Haptics

`navigator.vibrate`, only where it exists, only after a user gesture on the page, never under reduced motion. Two patterns: a single 10ms tick when a carry or sheet lands from the user's own tap; a double tick when a train on the Ride screen (the user's own trip) changes delay or track **(call)**. Nothing depends on it.

## The five moments

Moments 1 and 2 need values that change after render. On `main` today none do outside Ride's dev replay; WP4 brings live data. This package is built after WP4 **(owner)** and drives both moments from WP4's live values. In fixture mode the screens stay still: the fixture moment is fixed, and counting it down against the real clock would show times that are not real. There the two moments are shown only through the labelled replay and the Motion card. The shared minute timer runs only where the page shows values relative to the real present.

1. **Nearing departure** (`DepartureRow`, Now card, Ride). Three phases from `minutesUntil`, thresholds **(call)**: *calm* above 10 min, no motion. *Soon*, 10 to 2 min: the minutes figure Rolls on each change, fired by the shared minute timer. *Boarding*, under 2 min or `boarding` set: a Signal beat on the row's marker, on the one clock, drawn as a ring on the row's train chip (the row has no marker today), beside the existing word. On `departed` the row stays in the list, as it does today **(call: removing it would change what the board tells people, which is not a motion decision)**; the change into the departed state is a Depart: the chip and time dim with Roll while the trailing words slide out by `travel-2` in the train's direction of travel and "Departed" Arrives.
2. **Delays** (`DelayTag`, `TimeDisplay`, `DepartureRow`). When `delayMinutes` changes: the scheduled time gets a struck line drawn across it, the new time Arrives from `travel-2` below if later and above if earlier, the tag's figure Rolls. A second change mid-flight retargets. The existing live-region announcement is unchanged.
3. **Transfers.** The app has no multi-leg trips yet, and a Plan option's detail holds only a fare hint and a "Ride the N" button. So **(owner)**: the grammar defines the transfer now and the Motion card demonstrates it with labelled illustrative content: the time, train chip and track of each leg carry to their places, and a connector draws from the arriving leg to the departing one; cross-agency legs move identically. In the app, this package applies motion only to what exists: `ConnectionCard` opening (Doors, its departure times Arriving in order), and a Plan option carrying its train chip and time into its Ride page (moment 4). The Plan detail is not redesigned. Leg-to-leg motion in the app arrives with multi-agency trips.
4. **Between pages.** Cross-document View Transitions, already on. The root old page Departs and the new Arrives with `travel-2`; named elements carry: the train chip, the station name and the hero time, in addition to header and tab bar. Browsers without support get a plain page change. The runtime cannot span a page load, so it plays no part. Single-instance elements (the Now hero to Ride, a station name to its station page) are named in CSS. Carrying the tapped row out of a list needs its name set at click time; a few lines of inline script may do that **(call)**, counted in the 3 KB.
5. **Map tier changes** (`apps/web/src/map`). Snap length from rule 2; the selected train or station holds its place on screen through the snap; chips and the station plan Depart and Arrive around it. `apps/web/src/map/motion.ts` loses its own curve solver and reads from the kit's runtime.

## The runtime

Lives in `packages/ui/src/lib/motion/`, exported from `@caltrip/ui`, no dependencies. Shape **(call; names are the builder's to refine)**:

- `curves` and `readMotion()`: the curve functions, moved from `apps/web/src/map/motion.ts`.
- `brake(px)`: rule 2.
- `move(el, keyframes, opts)`: a retargeting wrapper round `element.animate` (rule 1).
- `useCarry(key)` or a `data-ct-carry` registration: rule 4.
- `beat(el)` and `onMinute(fn)`: rule 3.
- `tick(kind)`: haptics.
- Every function resolves straight to the end state under reduced motion.

Keyframes that stay in CSS (`ct-arrive`, `ct-depart`, `ct-fade`, `ct-draw`, `ct-shimmer`, `ct-signal`) move to one shared file in the kit, parameterised by `--ct-travel-*`; the per-component copies and the app's own `doors` and `fade` are deleted.

## Shipping

- A new work package, **WP7 Motion grammar** **(call)**: brief at `docs/roadmap/wp7-motion.md`, a GitHub issue from it, branch `thread/motion` from `main`, one PR. Order: after WP4 is merged **(owner)**, before WP5 (which measures the final script budget) **(call)** and WP6 (which publishes the Design System once). The brief is written against WP4's merged data shapes, so it is drafted once WP4 lands. It needs no live key: the live service's replay mode supplies changing values.
- Owns: `packages/ui/**`, `tools/design-system/**` only if the Motion card needs it, `apps/web/src/styles`, `apps/web/src/islands/**` (TSX and CSS), `apps/web/src/pages/**` and `apps/web/src/layouts/**` for view-transition names, `apps/web/src/map/motion.ts` and its callers. WP4 and WP5 also own `apps/web`, so this package must not run alongside either. `docs/kit.md`, `docs/screens.md`, `docs/map.md`, `CLAUDE.md`'s Motion line.
- Documentation: a Motion section in `packages/ui/BRAND.md` replacing the current paragraph, and a Motion card in the Design System showing each verb, the braking-distance rule and the reduced-motion twin.
- Verification as `CLAUDE.md` requires, plus: unit tests for `brake`, retargeting and the clock; Playwright runs with reduced motion emulated; a per-page script table showing growth of at most 3 KB gzip; axe clean in both themes at both sizes.

## Left to the builder

- Final curve values, lengths and the braking formula's constants, within the stated limits.
- The runtime's exact API and file split; whether carry is a hook, an attribute or both.
- How the Motion card is produced: a specimen component, or a bare preview folder like the Cover if the format shows one as a card.
- Which elements beyond the three named ones carry between pages.
- Milestone order inside the package.
