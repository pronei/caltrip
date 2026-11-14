# Motion Grammar (WP7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Caltrip one motion grammar (Arrive, Depart, Glide, Roll, Signal, Carry) with a small runtime that adds retargeting, braking distance, one clock and multi-part carry, and apply it to the five moments.

**Architecture:** Motion values live in one JSON file that feeds both `tokens.css` and a dependency-free runtime in `packages/ui/src/lib/motion/`. Keyframes live once, in a global kit stylesheet, and components opt in with global classes (`ct-arrive`, `ct-depart`), the same way they use `ct-sr` and `ct-motion` today. Kit components animate when their props change, so the app only has to pass changing values; between pages the browser's cross-document View Transitions do the carrying.

**Tech Stack:** TypeScript, React 18/19, CSS, Web Animations API, View Transitions, Vitest with jsdom, Astro 7.

**Spec:** `docs/superpowers/specs/2026-11-13-motion-grammar-design.md`. Read it first; this plan argues from it.

## Global Constraints

- **Do not start until WP4 (#70) is merged to `main`.** Branch `thread/motion` from `main` after that; one PR to `main`; never stack; don't merge.
- No island page grows by more than **3 KB gzip** (3072 bytes) of script against the Task 0 baseline. No motion dependency of any kind.
- React 18 **and** 19 compatible: no `use()`, ref-as-prop, `useActionState`, `useOptimistic`, `<form action>`.
- Nothing overshoots, bounces or loops except Signal. Arrive has no ease-in; Depart starts at zero velocity.
- Figures (times, train numbers, tracks, delay minutes) never fade and never show an intermediate value: text swaps at once at full opacity and travels at most 8px.
- In-page motion never blocks tapping or scrolling.
- Reduced motion (`prefers-reduced-motion: reduce`), read at call time: position changes are instant, a carry is an opacity change of at most 180ms, Signal stops, haptics are off.
- Motion values never go into `packages/ui/src/tokens/tokens.json`. Never edit `tokens.css` by hand; run `pnpm tokens`.
- Never draw an agency logo or wordmark. Demo content in the Motion card is labelled illustrative. No timetable value is invented.
- Colour meaning always travels with a word or glyph. Touch targets stay at least 44px.
- Never commit `dist/`, `.astro/` or `node_modules/`. Don't republish the Design System.
- A kit prop addition gets its own commit with the component's `README.md` and `preview.html` updated.
- Commit messages and the PR body end with the attribution lines your session gives you.

## Review Focus

1. **The tab was hidden or the phone asleep across a minute boundary.** On return the minutes shown are the current ones at once, not a minute late. Pinned in Task 4.
2. **Three updates arrive within 100ms.** One animation runs per element, continuing from where it is; nothing queues or snaps back. Pinned in Task 3.
3. **A sheet is reopened while it is still leaving.** It comes back and stays; it is never stuck half-out or unmounted. Pinned in Task 5.
4. **The page scrolls between two measurements.** Nothing carries because of scroll alone. Pinned in Task 5.
5. **No `element.animate`, no `navigator.vibrate`, or no DOM at all (server render).** Every runtime function applies the end state or does nothing, and never throws; importing the runtime on the server is safe. Pinned in Tasks 2 and 3.

## File structure

| Path | Responsibility |
|---|---|
| `packages/ui/src/tokens/motion.json` (new) | The only source of curve, length, travel and braking values |
| `packages/ui/scripts/build-tokens.mjs` | Emits the motion variables from `motion.json` |
| `packages/ui/src/lib/motion/values.ts` (new) | Typed access to `motion.json`; `easing()`, `cubicBezier()`, `curveFn()`, `reducedMotion()` |
| `packages/ui/src/lib/motion/brake.ts` (new) | `brake()`, `brakeZoom()` |
| `packages/ui/src/lib/motion/move.ts` (new) | `move()` (retargeting), `tick()` (haptics) |
| `packages/ui/src/lib/motion/clock.ts` (new) | `beat()`, `onMinute()` |
| `packages/ui/src/lib/motion/carry.ts` (new) | `carry()` |
| `packages/ui/src/lib/motion/hooks.ts` (new) | `useCarry()`, `usePresence()`, `useRoll()` |
| `packages/ui/src/lib/motion/index.ts` (new) | Re-exports; `packages/ui/src/index.ts` re-exports it |
| `packages/ui/src/components/motion.css` (new) | Every kit keyframe and the `ct-*` motion classes |
| `packages/ui/src/motion/preview.html` (new) | The Motion card |
| `packages/ui/test/*.test.ts(x)`, `packages/ui/vitest.config.ts` (new) | Kit tests |
| `apps/web/src/map/motion.ts` | Shrinks to map-only constants built on the kit runtime |
| `apps/web/scripts/script-growth.mjs` (new) | Fails when a page grows past the cap |

---

### Task 0: Open the work package and record the baseline

**Files:**
- Create: `docs/roadmap/wp7-motion.md`, `docs/handoff/motion/script-baseline.json`
- Modify: `docs/roadmap.md`

- [x] **Step 1: Confirm WP4 is merged.** Done 2026-11-13: `main` holds the merge of PR 87 (`thread/live-in-app`, commit `5358867`).
- [x] **Step 2: Read WP4's handoff** (`docs/handoff/live-in-app.md`). Done; Task 9 below is rewritten against it.
- [ ] **Step 3: Write `docs/roadmap/wp7-motion.md`** in the shape of `docs/roadmap/wp5-budgets.md`: labels `pass-3`, `kit`, `screen`, `map`; branch `thread/motion`; "Depends on: WP4 merged"; "You own" copied from the spec's Shipping section; milestones = Tasks 1 to 12 of this plan, one line each; "Done when" = Task 12's checks; a link to the spec and this plan.
- [ ] **Step 4: Update `docs/roadmap.md`.** Add a WP7 row to the package table and the dependency sketch (after WP4, before WP5). Append to decision D2: "2026-11-13: WP7 Motion may grow a page by up to 3 KB so that all four motion rules and haptics ship; WP5 measures after it."
- [ ] **Step 5: Leave the issue to the owner.** Do not create it. Write "issue: to be opened by the owner" in the roadmap row; the PR in Task 12 fills in the number once it exists.
- [ ] **Step 6: Record the baseline.** Run `pnpm install --frozen-lockfile && pnpm build && pnpm --filter @caltrip/web size --json > docs/handoff/motion/script-baseline.json`. Expected: a JSON file with one entry per page.
- [ ] **Step 7: Commit** `docs: WP7 motion brief, roadmap row, script baseline`.

### Task 1: Motion values, variables and the kit test runner

**Files:**
- Create: `packages/ui/src/tokens/motion.json`, `packages/ui/vitest.config.ts`, `packages/ui/test/tokens.test.ts`
- Modify: `packages/ui/scripts/build-tokens.mjs:39-47`, `packages/ui/package.json`, `packages/ui/tsconfig.json`

**Interfaces:**
- Produces: `motion.json` with exactly this content, and these CSS variables in `tokens.css`.

```json
{
  "ease": { "arrive": [0, 0, 0.2, 1], "depart": [0.4, 0, 1, 0.6], "glide": [0.3, 0, 0.2, 1], "roll": [0.4, 0, 0.2, 1] },
  "dur": { "roll": 180, "doors": 220, "stop": 320, "run": 600, "signal": 1600 },
  "travel": [2, 8, 16, 24],
  "brake": { "min": 180, "base": 120, "k": 14, "max": 640 },
  "departRatio": 0.75
}
```

- [ ] **Step 1: Add the test runner.** In `packages/ui/package.json` add devDependencies `vitest` (`^5.0.5`, as `apps/web`) and `jsdom`; add script `"test": "vitest run"`; change `check` to `pnpm tokens && tsc --noEmit && vitest run`. `vitest.config.ts`: `include: ["test/**/*.test.{ts,tsx}"]`, `environment: "jsdom"`. Add `"resolveJsonModule": true` to `packages/ui/tsconfig.json` and `"test/**/*"` to `include` (`tools/design-system/tsconfig.dts.json` extends it and keeps its own `include`). Run `pnpm install`.
- [ ] **Step 2: Write the failing test** `packages/ui/test/tokens.test.ts`: read `src/tokens/tokens.css` and assert it contains each of these lines' declarations:

```
--ct-ease-arrive: cubic-bezier(0, 0, 0.2, 1);
--ct-ease-depart: cubic-bezier(0.4, 0, 1, 0.6);
--ct-ease-glide: cubic-bezier(0.3, 0, 0.2, 1);
--ct-ease-roll: cubic-bezier(0.4, 0, 0.2, 1);
--ct-ease-doors: var(--ct-ease-arrive);
--ct-dur-roll: 180ms;  --ct-dur-doors: 220ms;  --ct-dur-stop: 320ms;  --ct-dur-run: 600ms;  --ct-dur-signal: 1600ms;
--ct-travel-1: 2px;  --ct-travel-2: 8px;  --ct-travel-3: 16px;  --ct-travel-4: 24px;
```

  and that `src/tokens/tokens.json` contains none of the strings `ease`, `travel`, `brake`.
- [ ] **Step 3: Run** `pnpm --filter @caltrip/ui test`. Expected: FAIL (`--ct-ease-arrive` missing).
- [ ] **Step 4: Create `motion.json`** as above and change the motion block of `build-tokens.mjs` to read it and emit those variables. Keep the comment explaining why motion is not in `tokens.json`. Run `pnpm tokens`.
- [ ] **Step 5: Run** `pnpm --filter @caltrip/ui test`. Expected: PASS.
- [ ] **Step 6: Commit** `kit: motion values in motion.json, new arrive/depart/travel variables`.

### Task 2: Runtime values and braking distance

**Files:**
- Create: `packages/ui/src/lib/motion/values.ts`, `brake.ts`, `index.ts`; `packages/ui/test/motion-values.test.ts`, `packages/ui/test/motion-ssr.test.ts`
- Modify: `packages/ui/src/index.ts` (add `export * from "./lib/motion";`), `apps/web/src/map/motion.ts`, `apps/web/src/map/map.test.ts:8`

**Interfaces:**
- Produces:

```ts
export type Curve = "arrive" | "depart" | "glide" | "roll";
export const EASE: Record<Curve, readonly [number, number, number, number]>;
export const DUR: { roll: number; doors: number; stop: number; run: number; signal: number }; // ms
export const TRAVEL: readonly number[];                 // px: [2, 8, 16, 24]
export function easing(curve: Curve): string;           // "cubic-bezier(0, 0, 0.2, 1)"
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number;
export function curveFn(curve: Curve): (t: number) => number;
export function reducedMotion(): boolean;               // false when there is no matchMedia
export function brake(px: number): number;              // ms, integer
export function brakeZoom(levels: number): number;      // ms, integer
```

- [ ] **Step 1: Write the failing tests.** `motion-values.test.ts`:

```ts
expect(brake(0)).toBe(180);      expect(brake(40)).toBe(209);
expect(brake(400)).toBe(400);    expect(brake(10000)).toBe(640);
expect(brake(-40)).toBe(209);    expect(brake(NaN)).toBe(180);
expect(brakeZoom(0)).toBe(220);  expect(brakeZoom(1.25)).toBe(320);
expect(brakeZoom(5)).toBe(640);  expect(brakeZoom(-5)).toBe(640);  expect(brakeZoom(9)).toBe(640);
expect(easing("arrive")).toBe("cubic-bezier(0, 0, 0.2, 1)");
// no overshoot, and the shapes the spec requires
for (const c of ["arrive", "depart", "glide", "roll"] as const)
  for (let t = 0; t <= 1; t += 0.01) { const y = curveFn(c)(t); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(1); }
expect(curveFn("arrive")(0.1)).toBeGreaterThan(0.1);   // no ease-in
expect(curveFn("depart")(0.1)).toBeLessThan(0.05);     // starts from rest
```

  `motion-ssr.test.ts` with `// @vitest-environment node` at the top: `await import("../src/lib/motion")` resolves, and `reducedMotion()` is `false`.
- [ ] **Step 2: Run** `pnpm --filter @caltrip/ui test`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** `brake(px) = round(clamp(min, base + k × √|px|, max))` from `motion.json`, with a non-finite input treated as 0. `brakeZoom(levels) = round(clamp(DUR.doors, 640 × √(|levels| / 5), 640))`. Move the `cubicBezier` solver verbatim from `apps/web/src/map/motion.ts`. No module-level access to `document`, `window` or `navigator`.
- [ ] **Step 4: Shrink `apps/web/src/map/motion.ts`.** Delete the solver, `fromCss` and `msFromCss`. Keep `SNAP_MS`, `GLIDE_MS` and `readMotion()` with the same types, now returning `{ doors: curveFn("arrive"), glide: curveFn("glide"), doorsMs: DUR.doors }`, and export `prefersReducedMotion` as an alias of the kit's `reducedMotion`, so `controller.ts` and `LiveMap.tsx` compile untouched (Task 11 finishes the job). Point `map.test.ts` at `cubicBezier` from `@caltrip/ui`.
- [ ] **Step 5: Run** `pnpm check`. Expected: PASS.
- [ ] **Step 6: Commit** `kit: motion runtime values and braking distance; map reads them`.

### Task 3: Retargeting moves and haptics

**Files:**
- Create: `packages/ui/src/lib/motion/move.ts`, `packages/ui/test/motion-move.test.ts`
- Modify: `packages/ui/src/lib/motion/index.ts`

**Interfaces:**
- Consumes: `brake`, `easing`, `reducedMotion`, `Curve`, `motion.json`'s `departRatio`.
- Produces:

```ts
export type MoveOptions = { from?: Keyframe; curve?: Curve; ms?: number; px?: number };
/** Animates el to `to`. If el is already moving, continues from where it is. Returns null when nothing animates. */
export function move(el: HTMLElement, to: Keyframe, opts?: MoveOptions): Animation | null;
export function tick(kind: "land" | "change"): void;
```

- [ ] **Step 1: Write the failing tests** (stub `HTMLElement.prototype.animate` with `vi.fn` returning `{ cancel: vi.fn(), finished: Promise.resolve(), onfinish: null }`; stub `getComputedStyle` per case):
  - `move(el, { transform: "none" }, { from: { transform: "translateY(8px)" }, px: 8 })` calls `animate` once with keyframes `[{ transform: "translateY(8px)" }, { transform: "none" }]`, `duration: 180` (that is `brake(8)`, clamped to the minimum), `easing: "cubic-bezier(0, 0, 0.2, 1)"`; and `el.style.transform` is `"none"` straight away.
  - Default curve is `"arrive"`; `curve: "depart"` with `px: 24` gives `duration: 142` (`round(0.75 × brake(24))`); an explicit `ms` wins over `px`.
  - **Retargeting:** a second `move` while the first is running cancels the first and starts from the computed style at that moment (stub returns `matrix(1, 0, 0, 1, 0, 3)`), ignoring its own `from`.
  - **Review Focus 2:** three `move` calls in a row leave `animate` called three times, `cancel` called twice, and exactly one animation not cancelled.
  - With `matchMedia("(prefers-reduced-motion: reduce)")` matching: `animate` is not called, the end style is applied, the return is `null`. Toggling the stub between two calls changes the behaviour (read at call time).
  - **Review Focus 5:** with `animate` deleted from the prototype, `move` applies the end style, returns `null`, does not throw.
  - `tick("land")` calls `navigator.vibrate(10)`; `tick("change")` calls it with `[10, 40, 10]`; no call when reduced motion matches, when `navigator.userActivation.hasBeenActive` is `false`, or when `navigator.vibrate` is undefined (and no throw).
- [ ] **Step 2: Run** `pnpm --filter @caltrip/ui test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the running animation per element in a module `WeakMap`; clear the entry in `onfinish`. Order inside `move`: read computed values for the keys of `to`, cancel the previous animation, write `to` to `el.style`, then `el.animate([start, to], { duration, easing })` with no `fill`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `kit: move() with retargeting, tick() haptics`.

### Task 4: One clock

**Files:**
- Create: `packages/ui/src/lib/motion/clock.ts`, `packages/ui/test/motion-clock.test.ts`
- Modify: `packages/ui/src/lib/motion/index.ts`

**Interfaces:**
- Produces:

```ts
/** Phase-locks every running CSS animation under root (pseudo-elements included) to the document timeline. */
export function beat(root: Element): void;
/** Calls fn at each wall-clock minute boundary from one shared timer. Returns unsubscribe. */
export function onMinute(fn: () => void): () => void;
```

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers()`, `vi.setSystemTime`):
  - At 12:00:20.000, two subscribers: neither is called after 39,999ms; both are called once at 40,000ms; both again 60,000ms later.
  - Only one timer is pending at any time whatever the subscriber count (`vi.getTimerCount()` is 1); after the last unsubscribe it is 0.
  - **Review Focus 1:** subscribe at 12:00:20, set the system time to 12:07:05 without advancing timers, dispatch `visibilitychange` with `document.visibilityState` stubbed to `"visible"`: subscribers are called once immediately. Dispatching it again in the same minute calls nothing.
  - `beat(root)`: with `root.getAnimations` stubbed to return two objects, both get `startTime = 0`. With `getAnimations` undefined it does nothing and does not throw. Under reduced motion it does nothing.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** `onMinute` arms `setTimeout(60000 − Date.now() % 60000)`, remembers the last minute it fired for, and re-arms after each fire. `beat` calls `root.getAnimations({ subtree: true })`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `kit: one clock, beat() and onMinute()`.

### Task 5: Carry, presence and roll

**Files:**
- Create: `packages/ui/src/lib/motion/carry.ts`, `hooks.ts`; `packages/ui/test/motion-carry.test.ts`, `packages/ui/test/motion-hooks.test.tsx`
- Modify: `packages/ui/src/lib/motion/index.ts`

**Interfaces:**
- Consumes: `move`, `brake`, `reducedMotion`, `TRAVEL`.
- Produces:

```ts
/** Records where el is under `key`. If `key` was last seen somewhere else on the page, glides el from there. */
export function carry(el: HTMLElement, key: string): Animation | null;
/** Attach the ref; the element carries after every commit that moves it. Keys are unique on a page at any moment. */
export function useCarry<T extends HTMLElement>(key: string): React.RefObject<T | null>;
/** Keeps a closing surface mounted while it Departs. Call done() from onAnimationEnd. */
export function usePresence(open: boolean): { present: boolean; leaving: boolean; done: () => void };
/** Attach the ref to a figure. When value changes (not on mount) the figure slides in 8px: from below if the value rose, from above if it fell. */
export function useRoll<T extends HTMLElement>(value: string | number | undefined): React.RefObject<T | null>;
```

- [ ] **Step 1: Write the failing tests.**
  `motion-carry.test.ts` (stub `getBoundingClientRect`, `scrollX/Y`, `animate`):
  - First `carry(el, "time")` returns `null` and animates nothing.
  - Rect moves from `(0, 100)` to `(0, 300)`: `animate` gets `[{ transform: "translate(0px, -200px)" }, { transform: "none" }]`, `easing` of glide, `duration: brake(200)` = 318.
  - A different element with the same key at a new place carries from the first one's place.
  - Two keys carried in the same frame each animate, independently.
  - **Review Focus 4:** rect `y` changes by −150 while `scrollY` changes by +150: `null`, no animation. A move of under 1px: `null`.
  - Reduced motion: `animate` gets `[{ opacity: 0 }, { opacity: 1 }]` with `duration: 180`.
  `motion-hooks.test.tsx` (render with `react-dom/client` and `act` from `react`):
  - `usePresence`: `open` true gives `{ present: true, leaving: false }`; rerender false gives `{ present: true, leaving: true }`; after `done()` gives `present: false`.
  - **Review Focus 3:** false then true again before `done()` gives `{ present: true, leaving: false }`, and a late `done()` call leaves it present.
  - Reduced motion: `open` false gives `present: false` in the same commit, no `done()` needed. A safety timer makes `present` false after `DUR.stop` ms if `done()` never comes.
  - `useRoll`: no `animate` call on mount; value `4 → 7` calls `animate` with first keyframe `{ transform: "translateY(8px)" }`; `7 → 5` with `translateY(-8px)`; `"18:20" → "18:27"` with `translateY(8px)`; the element's text is already the new value when `animate` is called; the keyframes contain no `opacity`; `undefined → 4` and `4 → undefined` call nothing (a first value is not a change).
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** `carry` keeps a module `Map<string, { x: number; y: number }>` in document coordinates (rect plus scroll) and delegates to `move` with `curve: "glide"` and `px` = distance. `useCarry` calls `carry` in a `useLayoutEffect` with no dependency list, guarded for the server. `useRoll` uses `move(el, { transform: "none" }, { from, px: TRAVEL[1], curve: "arrive" })`; numbers compare numerically, strings lexically.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `kit: carry(), useCarry, usePresence, useRoll`.

### Task 6: One keyframe file; components use the grammar on the way in

**Files:**
- Create: `packages/ui/src/components/motion.css`, `packages/ui/test/keyframes.test.ts`
- Modify: `packages/ui/src/index.ts` (import `./components/motion.css` beside `sr.css`); the module CSS and TSX of `Sheet`, `Dialog`, `Toast`, `OfflineBanner`, `ConnectionCard`, `StopsDisclosure`, `Timetable`, `Skeleton`, `LiveDot`; `apps/web/src/islands/RideIsland.{tsx,module.css}`, `PlanIsland.{tsx,module.css}`

**Interfaces:**
- Produces these global classes and keyframes (and nothing else animates in the kit):

| Class | Keyframes | Length | Curve | Inputs |
|---|---|---|---|---|
| `ct-arrive` | `ct-arrive`: from `opacity 0; translate(var(--ct-from-x, 0), var(--ct-from-y, var(--ct-travel-2)))`, `opacity 1` at 60%, to `none` | `var(--ct-ms, var(--ct-dur-doors))` | arrive | `--ct-from-x`, `--ct-from-y`, `--ct-ms` |
| `ct-depart` | `ct-depart`: the reverse, opacity reaching 0 at 100% | `calc(var(--ct-ms, var(--ct-dur-doors)) * .75)`, `fill-mode: both` | depart | same |
| `ct-fade` | opacity 0 to 1 | `--ct-dur-roll` | roll | |
| `ct-draw` | `scaleX(0)` to `scaleX(1)`, `transform-origin: left` | `--ct-dur-run` | glide | |
| `ct-signal` | `scale(1); opacity .55` to `scale(2.75); opacity 0`, infinite | `--ct-dur-signal` | arrive | |
| `ct-shimmer` | background-position `100% 0` to `-150% 0`, infinite | unchanged from `Skeleton` | linear | |
| `ct-stagger` | none: sets `animation-delay: calc(min(var(--i, 0), 5) * 30ms)` on an element that also has `ct-arrive` | | | `--i` |

  Under reduced motion every one of these has `animation: none`.

- [ ] **Step 1: Write the failing test** `keyframes.test.ts`: walk `packages/ui/src` and `apps/web/src`; looking at `.css` files and `<style>` blocks in `.astro` files only: (a) `@keyframes` appears only in `packages/ui/src/components/motion.css` and `apps/web/src/styles/app.css`; (b) `cubic-bezier(` appears only in `packages/ui/src/tokens/tokens.css`; (c) a literal time (`\d+(\.\d+)?m?s`, other than `0s` and `0ms`) inside a `transition` or `animation` declaration appears only in `tokens.css` and `motion.css`.
- [ ] **Step 2: Run** it. Expected: FAIL, listing the eleven keyframes and the literals (`RouteMark` 600ms, `RideIsland` 1s, `LiveDot`'s curve).
- [ ] **Step 3: Write `motion.css`** per the table.
- [ ] **Step 4: Convert each component.** Delete its `@keyframes` and `animation:` declaration, add the global class in TSX with `cx(...)`, and set the inputs in its module CSS:
  - `Sheet` bottom: `ct-arrive`, `--ct-from-y: var(--ct-travel-4)`; right: `--ct-from-x: var(--ct-travel-4); --ct-from-y: 0`.
  - `Dialog` (`[open]`): `ct-arrive`, `--ct-from-y: var(--ct-travel-3)`. `Toast`: `--ct-from-y: var(--ct-travel-3)`.
  - `OfflineBanner`: `--ct-from-y: calc(var(--ct-travel-2) * -1)`, `--ct-ms: var(--ct-dur-roll)`.
  - `ConnectionCard` panel, `StopsDisclosure` list, `PlanIsland` detail: `ct-fade`. `RideIsland` notice: `ct-arrive`.
  - `Timetable` now-line: `ct-draw`. `Skeleton`: `ct-shimmer`. `LiveDot`: the pulse becomes a real child `<span className="ct-signal">` in place of `::after`, so `beat()` can reach it in every browser; `LiveDot` calls `beat()` on its root in an effect on mount and whenever it stops being stale, and its README says every live dot on a screen pulses on one beat. Add a test to `packages/ui/test/keyframes.test.ts`'s neighbour `packages/ui/test/livedot.test.tsx`: rendering a fresh `LiveDot` sets `startTime = 0` on its (stubbed) animations; a stale one renders no `ct-signal` child.
  - Replace the literals: `RouteMark` `600ms` → `var(--ct-dur-run)`; `RideIsland` `.done` `1s` → `var(--ct-dur-run)`.
- [ ] **Step 5: Run** `pnpm check && pnpm build`. Expected: PASS. Then open two previews through `pnpm ds:build` output locally (Sheet, LiveDot) and confirm they animate; this guards against the bundler renaming a class.
- [ ] **Step 6: Commit** `kit: one keyframe file; components arrive with the grammar`.

### Task 7: Surfaces leave (Doors both ways) and land with a tick

**Files:**
- Modify: `packages/ui/src/components/{Sheet,Dialog,Toast}/{Name}.tsx`, their `README.md` and `preview.html`
- Test: `packages/ui/test/surfaces.test.tsx`

**Interfaces:**
- Consumes: `usePresence`, `tick`. No prop changes.

- [ ] **Step 1: Write the failing tests** (render with `react-dom/client`):
  - `Sheet`: `open` true then false leaves the `<section>` in the DOM with class `ct-depart` and `inert`; dispatching `animationend` on it removes it. Focus returns to the opener when `open` becomes false, not when the animation ends.
  - `Sheet` with `persistent` never gets `ct-depart`.
  - `Sheet` reduced motion: removed in the same commit.
  - `Toast`: `toast` set to `null` keeps the last message in the DOM with `ct-depart` until `animationend`; a new toast arriving meanwhile replaces it at once.
  - `Dialog`: `open` false adds `ct-depart` and calls `close()` only after `animationend`; Escape (the native `cancel`/`close`) still calls `onClose` once.
  - `tick("land")` is called when a `Sheet` opens and when `Sheet`'s `onHeightChange` button is pressed; not on first render.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** with `usePresence(open)`; render while `present`; add `ct-depart` and `inert` while `leaving`; call `done` from `onAnimationEnd` (ignore events bubbling from children: check `e.target === e.currentTarget`).
- [ ] **Step 4: Disclosures.** `ConnectionCard`'s panel and `StopsDisclosure`'s list are surfaces too. Where the panel is rendered conditionally from an `open` prop or state, use the same `usePresence` pattern with `ct-depart` (add the two cases to `surfaces.test.tsx`: stays with `ct-depart` until `animationend`). Where it is a native `<details>`, leave closing instant and record it in the handoff.
- [ ] **Step 5: Update** each `README.md` (one sentence: leaves with Depart, three quarters of its entry length; reduced motion closes at once) and each `preview.html` (a button that closes and reopens).
- [ ] **Step 6: Run** `pnpm check`. Expected: PASS.
- [ ] **Step 7: Commit** `kit: sheets, dialogs, toasts and disclosures depart; a tick when a sheet lands`.

### Task 8: Nearing departure and delays in the kit

**Files:**
- Modify: `packages/ui/src/components/TrainChip/*` and `DepartureRow/*` for the two new props (commit 1), then `DepartureRow/*`, `DelayTag/*`, `TimeDisplay/*` for the behaviour (commit 2)
- Test: `packages/ui/test/departure-motion.test.tsx`

**Interfaces:**
- Consumes: `useRoll`, `beat`.
- Produces: `TrainChipProps.signal?: boolean` ("A Signal ring round the chip while the train is boarding; always beside the word."). `DepartureRowProps.direction?: "nb" | "sb"` ("Which way the train runs; only steers the slide when the row becomes Departed. The route mark draws San Francisco on the left, so southbound moves right."). `DepartureRow` root gets `data-phase="calm" | "soon" | "boarding" | "departed"`, and `data-vt="chip"` on its lead span and `data-vt="time"` on a span wrapping the departure `TimeDisplay` (used by Task 10).

Phase rule: `departed` → `"departed"`; else `boarding` or `minutesUntil < 2` → `"boarding"`; else `minutesUntil <= 10` → `"soon"`; else (or `minutesUntil` undefined) → `"calm"`.

- [ ] **Step 1: Write the failing tests.**
  - `TrainChip signal` renders a child with class `ct-signal` and `aria-hidden="true"`; without `signal`, and with `departed`, it does not.
  - `DepartureRow` phases: `minutesUntil` 25 → `calm`; 10 → `soon`; 2 → `soon`; 1.9 → `boarding`; `boarding` with 25 → `boarding`; `departed` → `departed`; undefined → `calm`.
  - In `boarding` the chip has `signal` and the trailing text is still "Boarding" or "Now" (the word is unchanged).
  - `minutesUntil` 6 → 5 in `soon`: `animate` is called on the minutes figure only (a span holding just the number), and the text reads "in 5 min" already. 25 → 24 in `calm`: no `animate` call.
  - `DelayTag` `minutes` 4 → 7: `animate` first keyframe `translateY(8px)`; 7 → 4: `translateY(-8px)`; `undefined → 4` (first live value): no `animate`. Hidden text still reads "minutes late".
  - `TimeDisplay` `time` `"18:20" → "18:27"`: `animate` first keyframe `translateY(8px)`; the `<time>` text and `dateTime` are already the new value.
  - `departed` false → true: the trailing words element reads "Departed" at once and gets `ct-arrive` with inline `--ct-from-y: 0` and `--ct-from-x` of `-8px` for `direction="sb"` (it follows the train rightwards), `8px` for `"nb"`, and with no `direction` `--ct-from-x: 0; --ct-from-y: 8px`. A row rendered already departed gets no `ct-arrive`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement `TrainChip.signal` and `DepartureRow.direction`** (the prop and its use in the departed slide), update both `README.md` and `preview.html` files, run `pnpm --filter @caltrip/ui test`, and **commit** `kit: TrainChip signal ring; DepartureRow direction`.
- [ ] **Step 4: Implement the rest.** `useRoll` on the minutes figure (only while `soon`), on `DelayTag`'s figure and on `TimeDisplay`'s root. `DepartureRow` calls `beat()` on its root in an effect when the phase becomes `boarding`. The dim into `departed` is a `transition` on colour with Roll in the module CSS.
- [ ] **Step 5: Update** the three READMEs and previews (each preview gets a button that changes the value so the motion can be seen; values labelled illustrative).
- [ ] **Step 6: Run** `pnpm check`. Expected: PASS.
- [ ] **Step 7: Commit** `kit: nearing-departure phases and rolling delay and time figures`.

### Task 9: Wire the moments into the app

WP4 changed the ground this task stands on. Pages now run on the rider's real clock by default; the labelled fixture scenario runs only with `PUBLIC_SCENARIO=1` (`apps/web/src/lib/mode.ts` exports `SCENARIO`). Islands read the clock with `useNow(live?, everyMs = 15_000)` in `apps/web/src/lib/live.ts`, one `setInterval` per island, and live values with `useLive(topic)`. `StationBoardIsland` and `NowDeskIsland` already pass `minutesUntil`, `delayMinutes`, `boarding` and `departed` that change after hydration, so the kit behaviour from Task 8 runs as soon as it exists.

**Files:**
- Modify: `apps/web/src/lib/live.ts` (`useNow`), `apps/web/src/islands/StationBoardIsland.tsx`, `NowDeskIsland.tsx`, `RideIsland.tsx`, `PlanIsland.tsx`, `ConnectionListIsland.tsx`; `packages/ui/src/components/ConnectionCard/*`
- Test: `apps/web/test/motion-wiring.test.ts`

**Interfaces:**
- Consumes: `onMinute`, `useCarry`, `carry`, `tick` from `@caltrip/ui`; `SCENARIO` from `../lib/mode`.

Decisions:
- **One clock.** `useNow` keeps its `setInterval` (ages such as "updated 40 s ago" need the 15 s tick) and also subscribes with `onMinute(tick)` when `offset === 0` and `SCENARIO` is false, so every island's minutes change together on the wall-clock minute instead of up to 15 s late and one island at a time. With a replay offset or in the scenario it does not subscribe.
- **Direction.** `StationBoardIsland` passes `direction={p.id}` to each `DepartureRow`.
- **Rows glide.** In `StationBoardIsland` and `NowDeskIsland`, each row `<li>` is rendered through a small `Row` wrapper component (one shared file, `apps/web/src/islands/Row.tsx`) that calls `useCarry(key)` and writes `data-carry={key}`. Keys: `row-${panel.id}-${train}-${departs}` on the board, `desk-${train}-${departsAt}` on Now.
- **Plan filter.** The "Fastest only" checkbox hides rows in CSS without a React commit. In its change handler call `carry(li, \`opt-${train}-${dep}\`)` for every option `<li>` before the change takes effect and again in `requestAnimationFrame` after it, then `tick("land")` once.
- **Connections.** In `ConnectionCard`'s panel (kit, with its README line), each departure time gets `ct-arrive ct-stagger` with inline `--i` set to its index.
- **Delays where a pair exists.** Look in `RideIsland`, `SavedTripIsland` and `NowDeskIsland` for a scheduled time rendered beside a live or expected one. Where one exists, the scheduled one gets a struck line as a child `<span className="ct-draw">` and the live one is a `TimeDisplay` (which now rolls). Where none exists, do not add one: list it in your report as deferred.
- **Haptics.** In `RideIsland`, when the ridden train's live delay or track changes after the first live value, call `tick("change")`.

- [ ] **Step 1: Write the failing tests** in `apps/web/test/motion-wiring.test.ts`: (a) `Row` rendered to a string with key `row-nb-526-18:20` carries `data-carry="row-nb-526-18:20"`; (b) with `onMinute` mocked (`vi.mock("@caltrip/ui", ...)` keeping the real exports), mounting a component that calls `useNow()` subscribes once and unsubscribes on unmount; with an `offsetMs` of 5000 it does not subscribe; with `../lib/mode` mocked to `SCENARIO: true` it does not subscribe. Use `react-dom/client` with `// @vitest-environment jsdom` (add `jsdom` to `apps/web` devDependencies).
- [ ] **Step 2: Run** `pnpm --filter @caltrip/web test`. Expected: FAIL.
- [ ] **Step 3: Implement** the decisions above.
- [ ] **Step 4: Run** `pnpm check && pnpm build`. Expected: PASS, including `honest.mjs`.
- [ ] **Step 5: Commit** `screens: one clock for minutes, gliding rows, direction, ticks`.

### Task 10: Between pages

**Files:**
- Modify: `apps/web/src/styles/app.css:2-6`, `apps/web/src/layouts/Base.astro`, `apps/web/src/pages/ride/*.astro`, `apps/web/src/pages/stations/[id].astro`, `apps/web/src/pages/index.astro`
- Test: `apps/web/test/transitions.test.ts`

**Interfaces:**
- Consumes: `data-vt="chip"` and `data-vt="time"` from `DepartureRow` (Task 8).
- Produces: view-transition names `chip`, `time`, `station` (plus existing `header`, `tabbar`).

- [ ] **Step 1: Write the failing tests:** rendering a Ride page gives exactly one element styled `view-transition-name: chip` and one `time`; a station page exactly one `station`; no page has two elements with the same static name; `Base.astro`'s output contains one inline script starting `/*vt*/` and it is under 450 bytes; a jsdom test of that script's text: with a static `chip` on a hero and a click inside a row link holding another `data-vt="chip"`, afterwards only the row's element has the name.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `app.css`: two keyframes, `page-depart` (to `opacity 0; translateY(calc(var(--ct-travel-2) * -1))`) and `page-arrive` (from `opacity 0; translateY(var(--ct-travel-2))`). `::view-transition-old(root)` uses `page-depart`, `calc(var(--ct-dur-doors) * .75)`, `--ct-ease-depart`; `::view-transition-new(root)` uses `page-arrive`, `--ct-dur-doors`, `--ct-ease-arrive`. `::view-transition-group(chip)`, `(time)`, `(station)`: `--ct-dur-stop`, `--ct-ease-glide`. The reduced-motion rule (`navigation: none`) stays.
  - Static names only on destination elements, written as an inline `style="view-transition-name: chip"` together with `data-vt="chip"`: the Ride page's hero chip and time, the station page's `<h1>` (`station`). Source elements (board rows, the Now hero, Plan options, station links) carry `data-vt` only. Two elements with the same name on one page cancel the whole transition, so the script clears before it names.
  - Inline script in `Base.astro` (`is:inline`): on a capturing `click`, find the closest `a[href]`, take its closest `[data-vt-scope]` ancestor (or the link itself), and for each `[data-vt]` inside that: clear `style.viewTransitionName` on every other `[data-vt]` element with the same value in the document, then set it on this one. Start the script with the comment `/*vt*/` so the test can find it among `Base.astro`'s other inline scripts. Station links in lists carry `data-vt="station"` on the name. In `PlanIsland`, each option `<li>` gets `data-vt-scope`, its train number span `data-vt="chip"` and its departure time span `data-vt="time"`, so "Ride the N" carries both into the Ride page (this is the transfer moment's in-app half).
- [ ] **Step 4: Run** `pnpm check`. Expected: PASS. In Chrome, tap a board row into its Ride page and confirm the chip and time travel.
- [ ] **Step 5: Commit** `screens: pages depart and arrive; chip, time and station carry across`.

### Task 11: Map tier changes

**Files:**
- Modify: `apps/web/src/map/controller.ts:94,128,214-226,242,277`, `apps/web/src/map/motion.ts`, `apps/web/src/map/LiveMap.module.css:45`, `apps/web/src/map/map.test.ts`

**Interfaces:**
- Consumes: `brakeZoom`, `curveFn` from `@caltrip/ui`.
- Produces: `snapMs(fromZoom: number, toZoom: number): number` in `apps/web/src/map/motion.ts`, returning `brakeZoom(toZoom - fromZoom)`; `readMotion` and `SNAP_MS` are deleted.

- [ ] **Step 1: Write the failing tests** in `map.test.ts`: `snapMs(9, 14)` is 640; `snapMs(14, 9)` is 640; `snapMs(14, 15.25)` is 320; `snapMs(14, 14)` is 220.
- [ ] **Step 2: Run** `pnpm --filter @caltrip/web test`. Expected: FAIL (`snapMs` is not exported).
- [ ] **Step 3: Implement.** In `setView` and the recentre at line 277, the duration is `snapMs(this.map.getZoom(), camera.zoom)` (0 under reduced motion) and the easing is `curveFn("arrive")`. The vehicle animator takes `curveFn("glide")`. While snapping, keep the selected station's or train's chip visible: `data-snapping` hides every chip except the one marked `data-selected="true"`; the others return with `transition: opacity var(--ct-dur-roll) var(--ct-ease-roll)` when the snap ends (today they return with no transition). The Area tier still centres on its station, so "holds its place" in the spec is delivered as "stays visible and labelled throughout"; say so in the handoff's deviations.
- [ ] **Step 4: Run** `pnpm check`. Expected: PASS. Watch Line → Area → Station and back on `/map`.
- [ ] **Step 5: Commit** `map: snap length follows zoom distance; the selected chip stays through the snap`.

### Task 12: The Motion card, the brand book, the specs, and the proof

**Files:**
- Create: `packages/ui/src/motion/preview.html`, `apps/web/scripts/script-growth.mjs`, `docs/handoff/motion.md`, screenshots under `docs/handoff/motion/`
- Modify: `tools/design-system/build-ds.mjs:38-40`, `packages/ui/BRAND.md:19-21`, `docs/kit.md`, `docs/map.md:44-45`, `docs/screens.md`, `CLAUDE.md` (the Motion line under Component rules), `tools/design-system/README.md`

- [ ] **Step 1: The Motion card.** `preview.html`, line 1 `<!-- @dsCard group="Foundations" height=560 -->`, plain HTML plus `window.Caltrain` runtime calls, in light and dark like `LiveDot/preview.html`, every value labelled "illustrative". Four rows, each with a Replay `<button>`:
  1. **Verbs:** a block that Arrives, Departs, Glides and Rolls, each named with its curve and length.
  2. **Braking distance:** three blocks travelling 40, 200 and 600px with their lengths printed (209, 318, 463ms).
  3. **Retargeting and one clock:** a "+4" tag whose button changes it twice in quick succession; two Signal dots mounted 700ms apart that pulse together.
  4. **Carry (the transfer):** two legs as plain text rows with `LogoWell`-style dashed wells and no agency marks; the time, train number and track of each carry to a detail layout and a connector draws between them.
  A line at the bottom states the reduced-motion twin.
- [ ] **Step 2: Producer.** Beside the Cover step, copy `packages/ui/src/motion/preview.html` to `components/Motion/preview.html`. Run `pnpm ds:build -- --check`. Expected: `checked … components`, reproducible. Open the built preview locally at 390px in both themes with reduced motion on and off. If the Design System page turns out not to list a preview-only folder as a card (only WP6's publish can confirm), the fallback is a `MotionSpecimen` component; note this in the handoff for WP6.
- [ ] **Step 3: Words.** Replace the motion sentences in `BRAND.md` with a "Motion" section: the intent in two sentences, the verb table, the four rules in one line each, haptics, the reduced-motion twin. Bring `docs/kit.md` (line 13 and each changed component), `docs/map.md` (lines 44 to 45), `docs/screens.md` (the five moments, where each appears) and `CLAUDE.md`'s Motion line into agreement. Edit the spec where the build deviated.
- [ ] **Step 4: Budget gate.** `script-growth.mjs <baseline.json> <current.json> [--max 3072]` prints a per-page table of gzip before, after and difference, and exits 1 if any page grew by more than the cap. Run `pnpm build && pnpm --filter @caltrip/web size --json > /tmp/now.json && node apps/web/scripts/script-growth.mjs docs/handoff/motion/script-baseline.json /tmp/now.json`. Expected: exit 0. If it fails, cut nothing on your own: report the numbers to the owner.
- [ ] **Step 5: Verify, once.** `pnpm build && pnpm check && pnpm ds:build` green. Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, with `document.fonts` reporting Archivo loaded, for: Now, a station board, Plan, a Ride page, `/map` at each tier. Repeat one pass with `reducedMotion: "reduce"` and assert `document.getAnimations().length === 0` after load on each. Screenshots are taken after `Promise.all(document.getAnimations().map(a => a.finished))` so they show settled states.
- [ ] **Step 6: Handoff and PR.** `docs/handoff/motion.md` from the template, including: the script table; the deviations and deferrals noted in Tasks 7, 9 and 11; that haptics were not exercised on a real Android device; that cross-page carries were checked in Chrome and fall back to a plain page change elsewhere; the Motion card note for WP6. Fill `.github/pull_request_template.md`; `gh pr create --base main --title "motion: one grammar, a small runtime, five moments"`, closing the WP7 issue. Check the change on the PR's Cloudflare Pages preview before saying it is done. Don't merge.
- [ ] **Step 7: Commit** `docs: Motion card, brand book, specs and handoff` (before opening the PR).
