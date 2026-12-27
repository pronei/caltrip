# WP6 Release check: publish the Design System, canvas parity, every route

Issue #72, held by the owner (`docs/roadmap.md`). Labels: `pass-3`, `kit`, `screen`, `a11y`. Branch: `docs/release-check` from `main`. Agent: Claude Code with the Artifact tool and the owner's Design System connected.

You change no app code: you publish, verify and record. Read `CLAUDE.md`, `docs/roadmap.md`, `tools/design-system/README.md` and issues #34 and #59 (both closed; #34 has the grep commands).

## You own

- `tools/design-system/created-on-files.json`, `docs/kit.md`, `docs/handoff/release.md` and `docs/handoff/release/`
- The published Design System "Caltrip" (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd) and the canvas (https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X)

## Work

1. **#59.** Read `createdOnFiles` from the live system; if it differs from `created-on-files.json`, copy it in and commit.
2. **Publish**, from a full checkout of `main`: `pnpm ds:build`, then `/design-sync`. Install it on the canvas and confirm the boards mount `window.Caltrain.*`.
3. **Canvas parity.** Screenshot the deployed page beside each board at the same width and theme. One issue per deviation, labelled `screen` or `kit`. Mark superseded boards on the canvas.
4. **Every route**, at 390×844 and 1440×900, light and dark: `/`, `/plan`, `/ride/526`, `/stations`, a station page, `/timetable`, `/alerts`, `/map`, `/map/lines`, `/map/san-jose-diridon`, `/map/san-jose-diridon/platforms`. Screenshot, run axe, tab through with the keyboard, confirm Archivo is loaded, measure script (gzip and brotli).

## Done when

- [ ] The published system matches `main`; its URL and sync commit are in `tools/design-system/README.md`.
- [ ] No stubs and no hand-written fixtures remain; the grep commands in #34 return 0.
- [ ] `docs/handoff/release.md` has the results, the per-page script table and compressed screenshots.
- [ ] An issue for every failure, not a fix.

PR titled "docs: release check", closing #72.
