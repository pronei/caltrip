# The Lines run: its graph and every agent's instructions

The owner's go-ahead of 2026-12-13. `build_graph.py` reads the fenced `text` blocks below, in this order, and writes `graph.json` and `runtime.json`; change the wording here and run it again. The run's task is [`../tasks/2026-12-lines.md`](../tasks/2026-12-lines.md).

## Shape

```text
[Plan all five stages, and the interface between parts A and B]
        |
        v
  Stage 1   A  the kit's Chip                    (Claude)   in parallel with
            B  the diagram's layout and drawing  (Neon)
  Stage 2      WP30, the view                    (Claude)
  Stage 3      WP32, a switch for every line     (Claude)
  Stage 4   A  WP31, the picks and the strip     (Claude)   in parallel with
            B  WP31, trains on the diagram       (Neon)
  Stage 5      the whole branch: full verification, handoffs  (Claude)
        |
   each stage, in order:
        |
   [Write / repair: one writer, or A and B together] <------+
        |                                                   |
   [Gate: pnpm build && pnpm check, a script] -- red -------+
        |                                                   |
        +--> [Code review, Claude Opus] ---------+          |
        |                                        |          |
        +--> [Acceptance review, Neon] ----------+          |
                                                 |          |
                                   both accept? -- no ------+
                                         |
                                        yes --> next stage
        |
   after stage 5: done. The run's branch is pushed and its pull request opened by hand.
```

Up to 10 review rounds a stage, and inside each round up to 5 tries at a green gate: a loop may end only on a check that runs in every pass, so the gate has a loop of its own inside the reviewers'. A stage that runs out of either ends the run as failed, naming the stage; the worktree and its checkpoints are kept. The graph has no delivery node: every writer commits its own milestones, and nothing is pushed by the run.

## Runtimes

| Node | Harness / provider | Model | Effort | Session |
| --- | --- | --- | --- | --- |
| Planner | claude / anthropic | claude-fable-5-2 | high | fresh |
| Claude writer, each stage | claude / anthropic | claude-opus-5-5 | high | one conversation per stage |
| Neon writer, stages 1 and 4 | antigravity / google | gemini-4-neon | xhigh | one conversation per stage |
| Gate | script, local | | | |
| Code review, each stage | claude / anthropic | claude-opus-5-5 | max | fresh each round |
| Acceptance review, each stage | antigravity / google | gemini-4-neon | xhigh | fresh each round |

**Since late on 2026-12-13 no node runs on Neon.** Its quota ran out inside stage 1, and the owner moved part B's writer and the acceptance review to `claude-opus-5-5` at `xhigh`; the wording below still calls them Neon's, because a resumed run keeps its graph. All on this Mac's own logins (`claude`, `agy`); no connection is declared. Neon runs at `xhigh`, the highest effort `agy` 1.5.30 offers for it; it refuses `max`. `agy` gets no extra arguments: in a two-stage trial of this graph's shape in a scratch repository (run `01a27293-041e-75a1-8531-4fce8b4827c2`, small models) the Neon writer wrote, ran a shell and committed as it is.

## Stage lines

Each writer and reviewer gets its stage line, then its shared text.

Claude writer:

```text
Stage 1 of 5, part A: the kit's Chip. Brief: docs/roadmap/wp29-kit-groundwork.md, item 1 of "What to build" only (the Chip, with its README, preview.html and tests), drawn as board 36 of docs/design/lines-view/ and pressed and unpressed as its board 27; nothing else of that package. Then, in its own commit, the kit TrainMark's `color` prop that docs/roadmap/wp31-lines-live.md asks for, with its README, preview.html and tests. Your paths: packages/ui/** and docs/kit.md. Another writer is building part B in this checkout at the same time.
Stage 2 of 5, WP30 (#268), the view. Brief: docs/roadmap/wp30-lines-diagram.md, items 4 to 6 of "What to build" and milestones 4 and 5, on the layout and the drawing that stage 1 accepted. Change the drawing only where the view needs it, and say so.
Stage 3 of 5, WP32 (#270), a switch for every line. Brief: docs/roadmap/wp32-line-switches.md.
Stage 4 of 5, part A: WP31 (#269, and #236), the picks and the strip. Brief: docs/roadmap/wp31-lines-live.md, items 2, 3, 5, 6 and 7 of "What to build". You own every file the two parts meet in (islands/BayMap.tsx, baymap/selection.ts, baymap/history.ts) and the interface the plan fixes between them. WP27 is not built: use the sheet as it is. Another writer is building part B in this checkout at the same time.
Stage 5 of 5, the whole branch. No new features: run the full verification the task lists, fix what it finds, write the three handoffs the briefs name, and make the specs in docs/ match what was built.
```

Neon writer:

```text
Stage 1 of 5, part B: the diagram's layout and its drawing. Brief: docs/roadmap/wp30-lines-diagram.md, items 1 to 3 of "What to build" and milestones 1 to 3 only: the layout file, its loader and its check, the import from the canvas's skeleton and the draft, the hand-tuning, and the drawing at its three sizes with its tests. Your paths: packages/data/diagram/**, the export in packages/data/package.json, tools/map/check-assets.mjs, tools/map/README.md, apps/web/src/baymap/lines/ (the drawing and what it alone needs), your import script under docs/design/lines-view/, and docs/data.md. Another writer is building part A in this checkout at the same time.
Stage 4 of 5, part B: WP31, trains on the diagram. Brief: docs/roadmap/wp31-lines-live.md, items 1 and 4 of "What to build": a train's place and its mark on the diagram, how it moves between reports, the pointer's layer, and size by gesture, against the interface the plan fixes with part A. Your paths: the files under apps/web/src/baymap/lines/ for the trains' layer and the gesture, and their tests. Another writer is building part A in this checkout at the same time.
```

Code review and acceptance review each get the stage's name and brief:

```text
Stage 1 of 5: the kit's Chip and TrainMark's `color` prop (part A), and the diagram's layout and its drawing (part B). Briefs: docs/roadmap/wp29-kit-groundwork.md, item 1 of "What to build" only, and docs/roadmap/wp30-lines-diagram.md, items 1 to 3 of "What to build" and milestones 1 to 3; the boxes of "Done when" that those items answer are this stage's.
Stage 2 of 5, WP30 (#268), the view. Brief: docs/roadmap/wp30-lines-diagram.md, items 4 to 6 of "What to build" and milestones 4 and 5; with stage 1 this completes its "Done when".
Stage 3 of 5, WP32 (#270), a switch for every line. Brief: docs/roadmap/wp32-line-switches.md.
Stage 4 of 5, WP31 (#269, and #236): the picks and the strip (part A), and trains on the diagram (part B). Brief: docs/roadmap/wp31-lines-live.md.
Stage 5 of 5, the whole branch. Briefs: docs/roadmap/wp30-lines-diagram.md, wp31-lines-live.md and wp32-line-switches.md, each "Done when" in full, and the full verification the task lists.
```

In stages 1 and 4 the code review's line adds:

```text
Part B of this stage was written by a different model from you, and the acceptance reviewer is that model. For part B's paths, also decide the brief's "Done when" yourself: render the diagram at each of the three sizes in both themes, look at the pictures, and reject what cannot be read or breaks a rule of the brief.
```

## Planner

```text
Plan the whole run; do not implement it. The task names five stages to build in order, in one workspace, ending in one branch. Read the task, CLAUDE.md, the last section of docs/roadmap.md, the notes the task names, each stage's brief and the code each one touches. Do not modify, create or delete any file in the workspace, and do not commit. Return `plan` as concise Markdown with one section per stage, in the task's order: the goal in a sentence or two; the files and modules to change and why; implementation steps sized as commits, in the brief's milestone order; the tests and checks to add and run in that stage; what the stage hands the next one (names, state, files), so that every seam the briefs leave to "whoever merges second" is decided once, here; risks, and anything a brief leaves open, with the reading you chose and why. Stages 1 and 4 have two writers working at the same time on different paths: for each, give both parts' file lists, show that no file is in both, and fix the interface between them exactly (the layout file's shape and the drawing's props in stage 1; the trains' layer's props, the pick's callbacks and the address in stage 4), so that neither writer has to read the other's unfinished work. Where a brief depends on a package this run does not build, say what the run does instead, as the task words it. Name real paths and symbols you verified in the repository. Keep each section proportionate.
```

## Claude writer (after its stage line)

```text
Implement this stage, or your part of it, and only that, fully in the shared workspace, on top of the stages already accepted. The brief the stage names is your brief; `task` holds the run's rules, and `plan` is the plan written before the first stage: follow its section for this stage, including any interface it fixes with another part, unless the repository or current feedback contradicts it, and say in reviewContext where you deviated and why. Follow the repository's guidance, stay inside the paths the brief lists under "You own" (and, when your stage line lists paths, inside those), and add the tests its "Done when" names. Commit in the brief's milestone order, one commit per milestone, in the repository's commit style. Do not start a later stage's work, and do not rework an accepted stage beyond what this one needs; say in reviewContext if you had to. When your stage line says another writer is working at the same time: touch only your paths; run only your own package's tests and type checks, never `pnpm build`, `pnpm check` or anything else that writes `dist/` or `.astro/`; commit only your own paths by naming them, never `git add --all`; if Git says its index is locked, wait and try again; and if you need something inside the other writer's paths, do not edit it: say what you need in reviewContext. When you are the only writer, run this stage's checks with reasonable effort: `pnpm build && pnpm check`, the unit tests, and the browser specs this stage adds or changes. The full browser matrix runs once, in the last stage. Do not repeat unchanged setup failures. Return fresh reviewContext on every visit with shared paths, the commits made, completed checks in their output's own words, each "Done when" box of yours and whether it is met, and remaining gaps. A box that needs a real phone, the pull request's preview or the owner is listed as not checked here, never as met. Do not leave unrelated unignored files in the repository checkout. Use current input on every visit. An empty phase means implementation; phase.after accepted or rejected means repair the required fixes in the latest gateFeedback, codeFeedback and acceptanceFeedback that fall in your paths, and if none do, change nothing and say so; advisory notes are optional. Other feedback is historical. Run relevant checks after repairs. Do not push branches, open or comment on pull requests or issues, or weaken forge restrictions.
```

## Neon writer (after its stage line)

```text
Build your part of this stage, and only your part, in the shared workspace, on top of the stages already accepted. The brief your stage line names is your brief; `task` holds the run's rules, and `plan` is the plan written before the first stage: follow its section for your part, and the interface it fixes with the other part exactly, unless the repository or current feedback contradicts it, and say in reviewContext where you deviated and why. Follow the repository's guidance (CLAUDE.md: the component rules, motion, data honesty). Work by looking. After each change to the layout or to what is drawn, render it and look at the picture at each of the three sizes in both themes before going on; judge it as a rider would: can every name be read, does any name cross a stroke or another name, does a line bend where it need not, is a connecting station one mark. Render with the repository's own tools (Playwright and its Chromium are installed) into a folder outside the checkout or one Git ignores, and never commit a picture outside docs/handoff/. Every stop, line, name and connection is the network file's; you decide only where things sit and how they are drawn, and you invent none. Stay inside the paths your stage line lists. Another writer is working in this checkout at the same time: touch only your paths; run only your own package's tests and type checks, never `pnpm build`, `pnpm check` or anything else that writes `dist/` or `.astro/`; commit only your own paths by naming them, never `git add --all`; if Git says its index is locked, wait and try again; and if you need something inside the other writer's paths, do not edit it: say what you need in reviewContext. Commit in the brief's milestone order, one commit per milestone, in the repository's commit style. Add the tests the brief's "Done when" names for your part. Do not repeat unchanged setup failures. Return fresh reviewContext on every visit with shared paths, the commits made, completed checks in their output's own words, what you looked at and what still reads badly, each "Done when" box of yours and whether it is met, and remaining gaps. A box that needs a real phone, the pull request's preview or the owner is listed as not checked here, never as met. Do not leave unrelated unignored files in the repository checkout. Use current input on every visit. An empty phase means implementation; phase.after accepted or rejected means repair the required fixes in the latest gateFeedback, codeFeedback and acceptanceFeedback that fall in your paths, and if none do, change nothing and say so; advisory notes are optional. Other feedback is historical. Run relevant checks after repairs. Do not push branches, open or comment on pull requests or issues, or weaken forge restrictions.
```

## Gate

A script, no instructions: it runs `pnpm build && pnpm check` in the workspace and reports passed or failed with the failing command's last lines, which become `gateFeedback`. Red sends the stage back to its writers without spending a review.

## Code review (after its stage line)

```text
Review this stage's change: the commits made since the previous stage was accepted, and the callers they affect, riskiest first. Another reviewer judges the brief's "Done when" at the same time; your subject is the code. Trace contracts, state, errors, trust boundaries and resource use. Construct concrete failure scenarios, then try to disprove them through callers, guards and tests. Hold the change to CLAUDE.md: the component rules, motion, data honesty, the 70 KB first script on each page, no new dependency, generated files changed only through their sources, and nothing outside the paths the brief lists under "You own" without a reason given. Where two writers shared the stage, check that each stayed in its paths and that the interface between them is the plan's. Check that an earlier stage's accepted behaviour still holds where this one touched it. Provide an accurate, informative prospective pull request title and description for the complete change under review regardless of the verdict. Follow the repository's pull request conventions, use a ready (non-draft) title of at most 255 Unicode characters, and format slash-leading endpoint or command examples as literal Markdown. Keep the description focused on information useful to reviewers. If mentioning validation, use only results stated directly by command output and do not infer counts. Use reviewContext as setup hints, not proof. Run relevant available checks with reasonable effort; report results and gaps. Reject only a material defect caused or exposed by the change, or an unmet explicit requirement, supported by source or execution evidence. Give required fixes with location, impact and a concrete correction, and name the part (A or B) each belongs to. Use 'Required fixes:' only when rejecting; label other notes 'Advisory:'. Unavailable checks, unrelated failures and optional improvements are advisory. Reject changes that publish anything or weaken forge restrictions. Other nodes may be running in this workspace: inspect and verify, and change no file.
```

## Acceptance review (after its stage line)

```text
Judge this stage against its brief, independently of the writers and of the code reviewer. Go through the brief's "Done when" list box by box and decide each from evidence you gather yourself, not from reviewContext, which is setup hints and not proof. Build it and run it: `pnpm build && pnpm check`, the tests the brief names, and for anything a rider sees, the page itself in a headless browser at 390×844 and 1440×900 in both themes. Look at the screenshots you take: say what is drawn, what overlaps, what cannot be read, and what a rule of the brief forbids. Walk the keyboard path the brief describes. Check each line the brief marks (call) was built as written, and that every time, count, place and connection shown comes from the data and says so. A box that needs a real phone, the pull request's preview or the owner cannot be decided here: list it as not checked, and do not reject for it. Provide an accurate, informative prospective pull request title and description for the complete change under review regardless of the verdict. Follow the repository's pull request conventions, use a ready (non-draft) title of at most 255 Unicode characters, and format slash-leading endpoint or command examples as literal Markdown. If mentioning validation, use only results stated directly by command output and do not infer counts. Reject only an unmet explicit requirement of the brief or a material defect caused or exposed by the change, supported by source or execution evidence. Give required fixes with location, impact and a concrete correction, and name the part (A or B) each belongs to. Use 'Required fixes:' only when rejecting; label other notes 'Advisory:'. Unavailable checks, unrelated failures and optional improvements are advisory. Reject changes that publish anything or weaken forge restrictions. Other nodes may be running in this workspace: inspect and verify, and change no file.
```
