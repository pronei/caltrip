# The `caltrip` Zeroshot profile

`caltrip.profile.json` is the built-in "Software change" graph (merge delivery) with a `planner`
step in front of the change loop, for import into Zeroshot Platform: New profile → Personal → Blank
profile → name `caltrip` → Import a file.

| File                        | What it is                                                                      |
| --------------------------- | ------------------------------------------------------------------------------- |
| `caltrip.profile.json`      | The profile to import. Generated; don't edit by hand.                           |
| `software-change.base.json` | The base it is built from, in the editor's export shape (`name`, `graph`, `runtime`). |
| `build_profile.py`          | Applies the edits to a base: `python3 ops/zeroshot/build_profile.py [BASE.json]`. |

## The base is a stand-in for the Platform export

Neither the CLI nor the browser pane was signed in to Platform when this was built, so the base was
not downloaded from Profiles → `default`. Its graph is `zeroshot template show software-change
--ship --json` from CLI 17.6.2, which matches the export as described: 11 state records of 20
fields, `deliver` on `builtin.git-delivery.merge@3`, `maxIterations` 10. Its runtime is the
`codex`/`openai`/`medium` plan with `gpt-5.6` on each agent node. The envelope is the editor's own
(`ui/src/App.tsx` writes `{name, graph, runtime}`, two-space indent).

To rebase onto a real export, download it and run `python3 ops/zeroshot/build_profile.py
path/to/default.json`. If Platform's graph has moved on from 17.6.2 the result will differ from the
committed file; that diff is the thing to read.

## Edits

Graph: a `plan` string on all 11 state records; `planner` as `root.children[0]`; `plan` added to
`worker`'s input, bindings and instructions.

One change from the handoff: `planner`'s `worker` label is `caltrip.agent.planner@1`, not
`builtin.agent.software-worker@1`. A label names one contract per graph, and the CLI rejects the
handoff's version with `worker builtin.agent.software-worker@1 is reused with inconsistent
executable declarations (planner, worker)`. The hosted editor would have reported the same once the
missing runtime binding was out of the way. Labels are local to the graph and add no behaviour
(`docs/guides/review-loop.md`).

Runtime: default lane `claude`/`anthropic`; `size` and `deliver` untouched.

| Node         | Lane                 | Model              | Effort | Connection                           |
| ------------ | -------------------- | ------------------ | ------ | ------------------------------------ |
| `planner`    | default              | `claude-fable-5-2` | medium | `claude`: `CLAUDE_CODE_OAUTH_TOKEN`  |
| `worker`     | default              | `claude-opus-5-5`  | high   | `claude`: `CLAUDE_CODE_OAUTH_TOKEN`  |
| `code`       | default              | `claude-opus-5-5`  | max    | `claude`: `CLAUDE_CODE_OAUTH_TOKEN`  |
| `acceptance` | `antigravity`/`google` | `gemini-4-neon`  | xhigh  | `google`: `GEMINI_API_KEY`           |
| `deliver`    | (git delivery)       |                    |        | `github`: `GH_TOKEN`                 |

## Open questions, settled from the zeroshot source (`origin/main`, 2026-12-09)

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

By script: 11 state records each carry `plan`; the five executable nodes (`planner`, `worker`,
`acceptance`, `code`, `deliver`) each have a runtime binding and nothing else does; with the edits
undone the graph is byte-identical to the base.

Local trial, run `01a25ee9-9e6c-7a50-8e08-7fd7a66016bb`: the same edits on the `--delivery none`
template, no connections (native logins), in a scratch repository, task "append one line to
README.md". It succeeded on the first round. The planner returned `plan`, and the worker's
`reviewContext` ends "I made no deviations from the plan". Merge delivery was not exercised.

## Before importing

- A Gemini connection named `google` with the field `GEMINI_API_KEY` (there is none yet).
- The personal `claude` connection with `CLAUDE_CODE_OAUTH_TOKEN` (exists).
- `github` with `GH_TOKEN` for delivery, as the default profile already uses.

Accept when the editor says "Profile valid", shows 5 activities, and "Connections it uses" lists
nothing as Missing.
