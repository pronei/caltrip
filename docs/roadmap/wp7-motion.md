# WP7 Motion grammar

Labels: `pass-3`, `kit`, `screen`, `map`. Branch: `thread/motion` from `main`. Agent: any.

You are one thread building the motion grammar: a small set of verbs, a tiny runtime, and five moments in the app. Read `CLAUDE.md`, `docs/roadmap.md` › Sizing rules, `docs/handoff/live-in-app.md`, and the two documents below.

- Spec: [`docs/superpowers/specs/2026-11-13-motion-grammar-design.md`](../superpowers/specs/2026-11-13-motion-grammar-design.md)
- Plan: [`docs/superpowers/plans/2026-11-13-motion-grammar.md`](../superpowers/plans/2026-11-13-motion-grammar.md)

**Depends on:** WP4 merged. It needs no live key: the live service's replay mode supplies changing values. WP4 and WP5 also own `apps/web`, so this package must not run alongside either. It runs before WP5, which measures the final script budget, and before WP6, which publishes the Design System once.

## You own

- `packages/ui/**`
- `tools/design-system/**`, only if the Motion card needs it
- `apps/web/src/styles`
- `apps/web/src/islands/**` (TSX and CSS)
- `apps/web/src/pages/**` and `apps/web/src/layouts/**`, for view-transition names
- `apps/web/src/map/motion.ts` and its callers
- `docs/kit.md`, `docs/screens.md`, `docs/map.md`, and `CLAUDE.md`'s Motion line

## Milestones (one commit each, one PR at the end)

1. **Motion values, variables and the kit test runner.** Task 1.
2. **Runtime values and braking distance.** Task 2.
3. **Retargeting moves and haptics.** Task 3.
4. **One clock.** Task 4.
5. **Carry, presence and roll.** Task 5.
6. **One keyframe file; components use the grammar on the way in.** Task 6.
7. **Surfaces leave (Doors both ways) and land with a tick.** Task 7.
8. **Nearing departure and delays in the kit.** Task 8.
9. **Wire the moments into the app.** Task 9.
10. **Between pages.** Task 10.
11. **Map tier changes.** Task 11.
12. **The Motion card, the brand book, the specs, and the proof.** Task 12.

## Done when

- [ ] Per-page script table (gzip, before and after) in the PR: no page grew by more than 3 KB gzip (3072 bytes) against `docs/handoff/motion/script-baseline.json`, checked with `apps/web/scripts/script-growth.mjs`.
- [ ] `pnpm build && pnpm check && pnpm ds:build` green.
- [ ] Playwright screenshots and `@axe-core/playwright` (WCAG 2.2 A/AA) at 390×844 and 1440×900, light and dark, with `document.fonts` reporting Archivo loaded, for Now, a station board, Plan, a Ride page and `/map` at each tier.
- [ ] One pass with `reducedMotion: "reduce"`: `document.getAnimations().length === 0` after load on each page.
- [ ] Unit tests for `brake`, retargeting and the clock pass.
- [ ] The Motion card, the `BRAND.md` Motion section, and the specs agree with what was built.
- [ ] `docs/handoff/motion.md` from the template; the change checked on the PR's Cloudflare Pages preview.
- [ ] No timetable value invented; demo content labelled illustrative.

PR titled "motion: one grammar, a small runtime, five moments", closing this issue. Don't republish the Design System; WP6 does it once.
