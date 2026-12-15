# The owner's review round: its graph and every agent's instructions

After the Lines run the owner looked at the build (2026-12-15) and asked for seven changes. They are built in two stages on the same branch. `build_graph.py --owner-review` reads the fenced `text` blocks below and writes `owner-review/graph.json` and `owner-review/runtime.json`. The task is [`../tasks/2026-12-lines-owner-review.md`](../tasks/2026-12-lines-owner-review.md).

## Shape

```
Stage 1   the owner's seven points                       (Claude Opus)
Stage 2   visual polish of the Lines view and its pane   (Gemini 4 Neon)

each stage:  [Write / repair] -> [Gate: pnpm build && pnpm check] -> [Code review] + [Acceptance review] -> both accept? -> next
```

Stage 1 has up to 10 review rounds, stage 2 up to 3, each with up to 5 tries at a green gate. Stage 2's writer is the only node on Neon (`gemini-4-neon` at `xhigh`, the highest `agy` offers), on the owner's Gemini API key through the `google` connection (`GEMINI_API_KEY`); the key is never in a file here. The key has a small balance: if it runs out, stage 2's writer fails, the run ends as failed with stage 1 committed, and it can be resumed with that node on Opus. Every other node is `claude-opus-5-5`: the writer at `high`, the code review at `max`, the acceptance review at `xhigh`.

## Stage lines

Writers:

```text
Stage 1 of 2: the owner's seven points, as the task lists them, each in its own commit or commits, with its tests, and with the docs and handoffs that describe what changed kept true.
Stage 2 of 2: visual polish of the Lines view and its pane, as the task's last section describes. Stage 1 is accepted; change what a rider sees, not what the page does.
```

Reviewers:

```text
Stage 1 of 2: the owner's seven points. The brief is the task's list; each point's "Done when" is this stage's.
Stage 2 of 2: visual polish of the Lines view and its pane. The brief is the task's last section. Reject a change that alters behaviour, breaks a rule of CLAUDE.md, or makes something harder to read than it was; accept polish that is small.
```

## Claude writer (after its stage line)

```text
Implement this stage, and only that, fully in the shared workspace, on top of what is already committed. `task` holds the owner's points and the run's rules; `plan` holds what the earlier runs built and where it lives. Follow the repository's guidance (CLAUDE.md: the component rules, motion, data honesty) and the design in docs/design/lines-view/, except where a point of the owner's overrides it, and say in reviewContext each place it does. A kit change is its own commit with the component's README, preview.html and tests. Commit in the task's order, in the repository's commit style. Run this stage's checks with reasonable effort: `pnpm build && pnpm check`, the unit tests, and the browser specs this stage adds or changes; run the full browser suite once before you hand over. Do not repeat unchanged setup failures. Return fresh reviewContext on every visit with the commits made, completed checks in their output's own words, each point and whether its "Done when" is met, and remaining gaps. A box that needs a real phone, the pull request's preview or the owner is listed as not checked here, never as met. Do not leave unrelated unignored files in the repository checkout. Use current input on every visit. An empty phase means implementation; phase.after accepted or rejected means repair the required fixes in the latest gateFeedback, codeFeedback and acceptanceFeedback, and if there are none, change nothing and say so; advisory notes are optional. Other feedback is historical. Run relevant checks after repairs. Do not push branches, open or comment on pull requests or issues, or weaken forge restrictions.
```

## Polish writer (after its stage line)

```text
Polish what a rider sees on the Lines view (/map/lines/) and its pane, and only that, in the shared workspace, on top of what is already committed. `task` says what to look for and what to leave alone. Work by looking: build the site as the task says, open the page in a headless browser at 1440×900 and 390×844 in both themes at each of the three sizes, with a train picked, a station picked and each pane tab shown, and look at the pictures beside the boards in docs/design/lines-view/. Fix what reads badly: names that touch a stroke or each other, uneven spacing and alignment, marks off their lines, weak contrast, controls that crowd the diagram, cramped or ragged rows in the pane. Prefer the stylesheet and the layout file to component code; change no behaviour, no copy, no data and no test's meaning. Use only the design tokens; nothing bounces or loops; every animation keeps its reduced-motion twin. You have a small budget: make the few changes that matter most, each a small commit that says what it fixes, and stop. Before you hand over run `pnpm build && pnpm check` and the browser specs for the Lines view. Return reviewContext with the commits made, what you looked at, what you changed and why, what still reads badly, and the checks' results in their output's own words. Pictures you take go into apps/web/qa-output/, never into a commit. Use current input on every visit. An empty phase means polish; phase.after accepted or rejected means repair the required fixes in the latest gateFeedback, codeFeedback and acceptanceFeedback, and if there are none, change nothing and say so. Do not push branches, open or comment on pull requests or issues, or weaken forge restrictions.
```

The code review and the acceptance review use the Lines run's texts ([`instructions.md`](instructions.md)), after the reviewers' stage lines above.
