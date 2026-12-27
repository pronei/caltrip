> A past task, kept as it was run. The briefs, notes and handoffs it names are deleted; read them in git at `7fd459f` (`git show 7fd459f:<path>`). The map's specs are now in `docs/map/`.

**This run picks up an earlier one.** Read this section first; the task below it is the earlier run's and holds unchanged, except where this section says otherwise.

The earlier run (`01a272ab-6483-77a1-8328-214d1d658c3b`) died with the machine on 2026-12-14, during stage 4's third review round. Its work is the branch you are on:

- **Stages 1, 2 and 3 are accepted** and committed: the kit's Chip and TrainMark's `color`, the diagram's layout and drawing, the Lines view, and a switch for every line. They are not this run's to rework, beyond what stage 4 or 5 needs.
- **Stage 4 is written, and was repaired twice after review**, and is committed: trains on the diagram, size by gesture, the picks, the strip, the phone, the words. `pnpm build && pnpm check` passed on its last tree. Its third review had not finished, so it is not accepted.
- **Stage 5 has not started.**

This run does stage 4 and then stage 5, and no other stage.

**Stage 4's writers, on your first visit** (an empty `phase`): do not write the stage again. Read `git log` for what is there, check your part against your brief and its "Done when" box by box, fix what is missing or wrong, run your own checks, and say in `reviewContext` what you found and changed. If your part needs nothing, change nothing and say so. The reviews that follow are full reviews of stage 4.

The `plan` you are given is the earlier run's, written before stage 1. Its sections for stages 4 and 5 hold; where it says something is not built yet and the branch shows it is, the branch is right. No Neon model runs here: "part B" and "the acceptance reviewer" are Claude Opus, so the line in the code review's instructions about part B being written by a different model no longer applies as a difference of model, and its checks of part B's pictures still do.

---

Build the map's Lines view in pronei/caltrip: three work packages and the one kit part they need, in five stages, in one checkout, on one branch. The owner opens one pull request to `main` from it by hand when the run ends.

Read `CLAUDE.md` first (Runtime and commands, Component rules, Data honesty, Shipping a work package), then the section of `docs/roadmap.md` headed "The map's lists become a view, Lines", the notes in `docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`, and your stage's brief. The design is `docs/design/lines-view/`: its `README.md` lists 38 boards, the pictures are beside it, and `source/` holds each board's markup. Board 29 (`29-Spec.png`, `source/Spec.dc.html`) is the spec: rulings, measurements at each size, motion, keyboard order, what a screen reader hears. Where the canvas and a brief differ the canvas wins, and each brief lists what the canvas changed.

## The stages, in this order

1. **Part A:** the kit's Chip (`docs/roadmap/wp29-kit-groundwork.md`, item 1 of "What to build" only) and the kit TrainMark's `color` prop (`docs/roadmap/wp31-lines-live.md`). **Part B, at the same time:** the diagram's layout file, its check and its drawing at three sizes (`docs/roadmap/wp30-lines-diagram.md`, items 1 to 3, milestones 1 to 3).
2. **WP30 (#268), the view:** the page, the fourth shortcut, scrolling, size, systems, the link from Bay (items 4 to 6, milestones 4 and 5).
3. **WP32 (#270), a switch for every line** (`docs/roadmap/wp32-line-switches.md`).
4. **WP31 (#269, and #236).** **Part A:** the picks, the strip, where it opens, the phone, the words (items 2, 3, 5, 6 and 7). **Part B, at the same time:** trains on the diagram and size by gesture (items 1 and 4).
5. **The whole branch:** the full verification below, the handoffs, the docs. No new features.

## What this run does where a brief expects something else

- **One branch and one pull request**, so the lines in `CLAUDE.md` and the briefs about one package per thread, a branch per package and a pull request per package do not apply. Each package keeps its own commits, in its brief's milestone order, one commit per milestone. Nobody in the run pushes, opens or comments on a pull request or an issue.
- **WP29 is not built**, except its item 1, the Chip. Where that item and board 27 of the canvas differ on how a pressed chip looks, board 27 wins: an ink border, the dot filled, a check; unpressed, a dashed border and a hollow dot. #241, #239 and #243 are left alone.
- **WP27 (#247) is not built.** The phone's sheet is the one on `main`: WP31 uses it as it is, and anything a board shows of a dragged sheet is not this run's.
- **WP25 (#232) is not built.** A picked station opens the card of board 2 in the pane, and in the sheet under 900px.
- **The packages are built in order, not beside each other**, so every "if it has merged" in a brief is settled: stage 3 makes the Lines drawing follow the line switches (WP32, item 6) and adds `baymap/lineLabel.ts` as WP31's brief words it; stage 4 reads WP32's state and uses that `lineLabel`.
- **A "Done when" box that needs a real phone, the pull request's Pages preview or the owner** is listed as not checked here. It is never reported as met, and no reviewer rejects for it.

## This machine

- It is the owner's Mac, not a devbox. Node here is 24.23 and the repository pins 26: pnpm prints an "Unsupported engine" warning on every command, and `pnpm build && pnpm check` pass. The pull request's CI runs 26. Do not change `.nvmrc`, `engines` or `packageManager`, and do not install or switch Node.
- A fresh checkout has no `node_modules`: run `pnpm install --frozen-lockfile` once if it is missing.
- There is no 511 key here and none is needed. Do not run `pnpm --filter @caltrip/data gtfs`, a `tools/map` builder that fetches, `pnpm live:dev` with a key, or `/design-sync`. There is no `apps/web/.env`, so the map uses the committed dev tiles. Go is installed.
- The browser tests need the build CI's `e2e` job makes: `PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build`, then `pnpm --filter @caltrip/web e2e` (`.github/workflows/ci.yml`). Playwright's Chromium is installed.
- Never trust port 4321. `pnpm qa:browser` finds a free port itself. For `pnpm e2e` set `E2E_PORT`: 4401 for a stage's writer or its part A, 4402 for part B, 4411 for the code review, 4412 for the acceptance review. Stop every server you start, by its process id, and nothing else.
- Pictures you take to look at go outside the checkout or into `apps/web/qa-output/`, which Git ignores. A picture is committed only under `docs/handoff/<package>/`.

## Sharing the checkout

- **The gate** runs before every review: `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm check`, then the `e2e` build again, and it leaves `apps/web/dist/` as that build. Its result is in `gateFeedback`.
- **Reviewers do not build.** Two reviewers run at once and two builds in one checkout corrupt each other. Where your instructions say `pnpm build && pnpm check`, `gateFeedback` stands for it. Run what reads the tree or the build that is there: a package's unit tests (`pnpm --filter <package> exec vitest run`), `pnpm --filter @caltrip/web e2e` on your port, `pnpm qa:browser --routes <routes>`. If you must have another build, make it in a copy of the checkout outside it.
- **Two writers at once** (stages 1 and 4) follow their own instructions on this: their own paths, their own package's tests and type checks, commits by path, and no `pnpm build` or `pnpm check`. The gate builds for both when both are done.
- `ops/zeroshot/` is the run's own (its graph, its gate, this task) and nobody in the run changes it.

## Leave alone

- `packages/ui/src/tokens/tokens.css` and `packages/data/generated/**` are generated: change their sources, never the output, and do not refresh the schedule or the network file. The layout file is hand-kept and new, and is not one of these.
- No new dependency, no dependency or Node bump, no change to a workflow, a secret or a variable. LOOM is not installed, run or added to anything.
- Never commit `dist/`, `.astro/`, `node_modules/` or a picture outside `docs/handoff/`. Do not republish the Design System.
- No agency's logo or wordmark. Every stop, line, name and connection shown is the network file's; every time, count and place is the schedule's or the live feed's and says which.
- `/map/`'s first script is 68.3 KB of the 70 KB cap on `main`. The briefs' own limits on how much each page may grow hold.

## Verify, in stage 5

`pnpm build && pnpm check`; `pnpm ds:build` (the kit changed); the `e2e` build, then `pnpm --filter @caltrip/web e2e` and `pnpm qa:browser --no-js` with `/map/lines/` in its routes; `pnpm live:test` only if `services/live` changed. All green, or say exactly which command failed, its output, and whether `main` fails the same way. Do not weaken, skip or delete a test to get there.

## Write down, in stage 5

- `docs/handoff/lines-diagram.md`, `docs/handoff/lines-live.md` and `docs/handoff/line-switches.md`, each from `docs/handoff/TEMPLATE.md` and as its brief's "Done when" asks, with its pictures under `docs/handoff/<package>/`; the Chip and TrainMark's `color` in `docs/kit.md` and their own READMEs.
- In each handoff: every (call) built, every difference from the canvas, every "Done when" box and whether it is met, not met or not checked here, and why.
- `docs/handoff/lines-run.md`: a draft of the one pull request's description from `.github/pull_request_template.md` (what changed by package, how it was verified with the commands' own words, what is illustrative, which issues it closes: #268, #269, #270 and #236), and what the owner still has to check on a phone and on the Pages preview.
- The specs in `docs/` (`docs/map.md`, `docs/data.md`, `docs/kit.md`, `docs/roadmap.md`) say what was built.
