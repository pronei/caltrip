# WP6 Release check: publish the Design System, canvas parity, every route

Labels: `pass-3`, `kit`, `screen`, `a11y`. Branch: `docs/release-check` from `main`. Agent: Claude Code with the Artifact tool and the owner's Design System connected.

You are one thread doing what `docs/threads.md` planned as tasks 2.6 and 4.3, plus the Design System publish and #59. You change no app code: you publish, verify and record. Read `CLAUDE.md`, `docs/roadmap.md`, `tools/design-system/README.md`, every file in `docs/handoff/` and issues #34 and #59.

**Depends on:** WP5 merged; production deployed (D4).

## You own

- `tools/design-system/created-on-files.json`
- `docs/kit.md` (fold-back only), `docs/handoff/**`
- The published Design System "Caltrip" (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd) and the canvas (https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X)

## Work

1. **#59.** Read `createdOnFiles` from the live system; if it differs from `created-on-files.json`, copy it in and commit.
2. **Publish.** `pnpm ds:build`, then `/design-sync`, so the system carries the kit changes from WP1, WP2 and WP4. Install it on the canvas and confirm the boards mount `window.Caltrain.*`.
3. **Canvas parity.** For each board, screenshot the deployed page at the same width and theme and compare. One issue per deviation, labelled `screen` or `kit`. Mark boards the app has superseded.
4. **Every route.** At 390×844 and 1440×900, light and dark: screenshot `/`, `/plan`, `/ride/526`, `/stations`, a station page, `/timetable`, `/alerts`, `/map`, `/map/san-jose-diridon`, `/map/san-jose-diridon/platforms`; run axe; tab through each with the keyboard; confirm Archivo is loaded; measure script (gzip and brotli).
5. **Specs.** Move the kit deviations listed in `docs/handoff/ops-sweep.md` into `docs/kit.md`. Delete handoffs whose content the specs now carry.
6. **Tracker.** Tick #34's boxes and say what, if anything, keeps it open.

## Done when

- [ ] The published system matches `main`, and its URL and sync commit are recorded in `tools/design-system/README.md`.
- [ ] No stubs and no hand-written fixtures remain; the grep commands in #34 return 0.
- [ ] `docs/handoff/release.md` with the results, the per-page script table and compressed screenshots under `docs/handoff/release/`.
- [ ] An issue for every failure, not a fix.

PR titled "docs: release check", closing this issue, #59 and, if nothing is left, #34.
