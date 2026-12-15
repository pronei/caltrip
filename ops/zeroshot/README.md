# The `caltrip` Zeroshot profile

`caltrip.profile.json` is the built-in "Software change" graph (pull-request delivery) with a `planner`
step in front of the change loop and one reviewer instead of two, all on Claude Code. It is imported
into Zeroshot Platform as the personal profile `caltrip` (New profile → Personal → Blank profile →
Import a file).

| File                        | What it is                                                                      |
| --------------------------- | ------------------------------------------------------------------------------- |
| `caltrip.profile.json`      | The profile to import. Generated; don't edit by hand.                           |
| `software-change.base.json` | The base it is built from, in the editor's export shape (`name`, `graph`, `runtime`). |
| `build_profile.py`          | Applies the edits to a base: `python3 ops/zeroshot/build_profile.py [BASE.json]`. |

## The base is a stand-in for the Platform export

Neither the CLI nor the browser pane was signed in to Platform when this was built, so the base was
not downloaded from Profiles → `default`. Its graph is `zeroshot template show software-change
--pr --json` from CLI 17.6.2: `deliver` on `builtin.git-delivery.pr@2`, `maxIterations` 10. The
first version used `--ship` (merge delivery, as the handoff described the org default); it was
switched on 2026-12-10 because `CLAUDE.md` leaves merging to the owner and `main` deploys. A run
now ends with an open pull request, so CI, the Pages preview and CodeRabbit all see it. Its runtime is the
`codex`/`openai`/`medium` plan with `gpt-5.6` on each agent node. The envelope is the editor's own
(`ui/src/App.tsx` writes `{name, graph, runtime}`, two-space indent).

To rebase onto a real export, download it and run `python3 ops/zeroshot/build_profile.py
path/to/default.json`. If Platform's graph has moved on from 17.6.2 the result will differ from the
committed file; that diff is the thing to read.

## Edits

Graph:

- A `plan` string on every state record; `planner` as `root.children[0]`; `plan` added to
  `worker`'s input, bindings and instructions.
- `planner`'s `worker` label is `caltrip.agent.planner@1`, not the handoff's
  `builtin.agent.software-worker@1`. A label names one contract per graph, and the CLI rejects the
  reuse with `worker builtin.agent.software-worker@1 is reused with inconsistent executable
  declarations (planner, worker)`. Labels are local to the graph and add no behaviour
  (`docs/guides/review-loop.md`).
- The `acceptance` reviewer is gone and `code` is the only reviewer. `acceptance` was the node
  that judged the task against the request and wrote the pull request title and description and
  `phase.after`, so `code` now does all of that: its instructions open with the acceptance check,
  then the code review, then the title and description rules, then the tail both reviewers
  shared. Its label is `caltrip.agent.reviewer@1` because its contract changed. `parallel_reviews`
  is replaced by `code` itself, `review_result` reads only `code`, and `acceptanceFeedback` leaves
  the state (10 records of 19 fields: minus `acceptanceFeedback`, plus `plan`), the worker's input
  and the promoted paths. The worker's instructions name `codeFeedback` and "the independent
  reviewer".

Nothing checks the reviewer's work now: one Opus pass decides both "is the task met" and "is the
code sound". To get the second opinion back, delete the `drop_acceptance(root)` line in
`build_profile.py` and give `acceptance` a binding in `RUNTIME_NODES`.

Runtime: default lane `claude`/`anthropic`, no per-node lanes; `size` and `deliver` untouched.

| Node      | Model              | Effort | Connection                          |
| --------- | ------------------ | ------ | ----------------------------------- |
| `planner` | `claude-fable-5-2` | medium | `claude`: `CLAUDE_CODE_OAUTH_TOKEN` |
| `worker`  | `claude-opus-5-5`  | high   | `claude`: `CLAUDE_CODE_OAUTH_TOKEN` |
| `code`    | `claude-opus-5-5`  | max    | `claude`: `CLAUDE_CODE_OAUTH_TOKEN` |
| `deliver` | (git delivery)     |        | `github`: `GH_TOKEN`                |

## Open questions, settled from the zeroshot source (`origin/main`, 2026-12-09)

Questions 1 and 3 and the Gemini half of 5 no longer apply to this profile; they are kept for
the day a second lane comes back.

1. **Per-node harness.** The key is `lane: {"harness", "provider"}` on an `agent` binding
   (`docs/reference/runtime-plan.md`, "Per-node lanes"). The target must advertise
   `openengine.node-runtime-lanes/v1`.
2. **Claude auth.** `{"claude": ["CLAUDE_CODE_OAUTH_TOKEN"]}` is honoured. The claude/anthropic
   lane accepts any one of `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`,
   `CLAUDE_CODE_OAUTH_REFRESH_TOKEN` (`harnesses/adapters/core/claude/access.rs`), and the match is
   on field names across all of a node's connections, not on the connection's name
   (`native_v2_candidate/provider_access.rs`, `supports_authored_access`). No `anthropic`
   connection is added when the field is declared.
3. **Gemini auth.** The canonical connection is `google` with the field `GEMINI_API_KEY`
   (`antigravity/registration.rs`); contained targets always need it.
4. **Effort.** Zeroshot passes the value straight through as `--effort` and does not check it
   against the model. `claude` 2.1.340 lists `low, medium, high, xhigh, max`; `agy` 1.5.27 lists
   `none|low|medium|high|xhigh|max`. Both `max` and `xhigh` ran in the trial below.
5. **Model ids.** Zeroshot keeps no catalog; the ids go to each CLI as written. The three Claude
   ids and `gemini-4-neon` all ran locally. Not checked: `gemini-4-neon` under an API key on
   Platform. Local `agy models` (Google sign-in) lists `gemini-4-neon-xhigh` and siblings rather
   than a bare `gemini-4-neon`, so if the first hosted run rejects the model, try that id.

Also: `sessionScope` takes `execution` or `node_instance` (there is no `node`). The profile sets
none, as in the base, so every node gets a fresh session each visit.

## Verification

```console
$ zeroshot run --title "caltrip profile check" --graph graph.json --runtime-config runtime.json \
    --input input.json --validate-only
{"valid":true}
```

`graph.json` and `runtime.json` are the profile's two halves. The local target offers only the
`host` size, so `size: "medium"` was left out of `runtime.json` for this command; with it the only
error is `this target does not offer run size medium`.

By script: all 10 state records carry `plan` and none carries `acceptanceFeedback`; the four
executable nodes (`planner`, `worker`, `code`, `deliver`) each have a runtime binding and nothing
else does; no `acceptance` or `gemini` string is left in the file.

Local trials, each the same edits on the `--delivery none` template with no connections (native
logins), in a scratch repository, task "append one line to README.md". Delivery was not exercised.

- Two reviewers (the earlier version, Gemini on `acceptance`), run
  `01a25ee9-9e6c-7a50-8e08-7fd7a66016bb`: succeeded on the first round; the planner returned
  `plan` and the worker's `reviewContext` ends "I made no deviations from the plan".
- One reviewer (this version): run `01a25ef4-215e-7d22-867f-0a18b62b9744`: succeeded on the first
  round, with `code` returning the verdict, title and description on its own.

## Import

Imported on 2026-12-09 through Chrome as the personal profile `caltrip` in the org "atropos". The
editor reported "Profile valid" and 4 activities. After saving, the profile list shows it as
Configured, and "Connections it uses" lists `claude` (`CLAUDE_CODE_OAUTH_TOKEN`) and `github`
(`GH_TOKEN`), both Personal, nothing Missing. No Gemini connection is needed.

That import was the merge-delivery version. On 2026-12-10 the saved profile's graph was replaced
with this file's `graph` through the editor's Graph JSON dialog and saved: "Profile valid", 4
activities, delivery "Pull request", the same two connections. The runtime needed no change.

Re-importing under the same name is refused ("This profile already exists"). To update the saved
profile, paste the new `graph` into its Graph JSON dialog (`{ }` in the editor's toolbar), apply,
and save; a runtime change goes through the Runtime panel.

## The Lines run, 2026-12-13

A second graph, for one long local run: WP30, WP31, WP32 and the kit's Chip in five stages on one
branch. It is in [`lines/`](lines/): [`instructions.md`](lines/instructions.md) has the shape and
every agent's instructions, `build_graph.py` writes `graph.json` and `runtime.json` from it, and
`gate.py` is the script gate (`pnpm build && pnpm check`, then the build the browser tests need).
The task is [`tasks/2026-12-lines.md`](tasks/2026-12-lines.md). It runs on this Mac's own `claude`
and `agy` logins, because Platform has no Antigravity lane, and has no delivery node: the branch
is pushed and its pull request opened by hand.

```console
$ python3 ops/zeroshot/lines/build_graph.py
$ python3 -c 'import json; print(json.dumps({"task": open("ops/zeroshot/tasks/2026-12-lines.md").read()}))' > /tmp/lines-input.json
$ zeroshot run --title "Lines" --graph ops/zeroshot/lines/graph.json \
    --runtime-config ops/zeroshot/lines/runtime.json --input /tmp/lines-input.json --worktree
```
