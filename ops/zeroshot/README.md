# The `caltrip` Zeroshot profile

One task in, one open pull request out; the owner merges. It runs locally only: Zeroshot 18.3 refuses script nodes on named targets and Platform ("script bindings currently require local execution"), and refuses per-node permissions there too.

```
planner -> worker -> gate -> code + look -> full -> deliver
             ^        red       rejected     red    CI red, conflict
             +---------+------------+--------+---------+
```

| Node | What it does | Runs on |
| --- | --- | --- |
| `planner` | Reads the task and the repo, returns the plan. | `claude-fable-5-2`, medium |
| `worker` | Builds, and repairs what comes back. Returns `blocked` when it cannot do the task. | `claude-opus-5-5`, high |
| `gate` | `gate.py`: `pnpm install --frozen-lockfile`, `pnpm verify`. Red goes straight back to the worker. | script |
| `code` | Is the task as asked met? Then: is the code sound? Writes the PR's title and description. | `claude-opus-5-5`, max |
| `look` | Opens the pictures `qa:browser` kept and the boards the task names. Accepts at once when nothing visual changed. | `claude-fable-5-2`, medium |
| `full` | `gate.py --full`: `pnpm e2e` on the build the gate made, once both reviewers accept. | script |
| `deliver` | Commits, pushes, opens the pull request, watches its checks. | git delivery |

Ten rounds at most. A worker that reports `blocked`, or a machine that cannot start pnpm, ends the run at `gate_blocked` with the reason in `zeroshot status`.

## Files

`build_profile.py` holds the instructions, permissions, models and edges, and writes `caltrip.profile.json` (don't edit that) from `software-change.base.json`, the CLI's own template. `tasks/` has past tasks.

## Build, check, register

On each machine, from a checkout that has this folder committed. Register again after every change here.

```console
python3 ops/zeroshot/build_profile.py --split /tmp/caltrip-zs
echo '{"task":"Append one line to README.md"}' > /tmp/caltrip-zs/input.json
zeroshot run --title check --graph /tmp/caltrip-zs/graph.json --runtime-config /tmp/caltrip-zs/runtime.json --input /tmp/caltrip-zs/input.json --validate-only
zeroshot profile set caltrip --graph /tmp/caltrip-zs/graph.json --runtime-config /tmp/caltrip-zs/runtime.json
```

The machine needs `claude` and `gh` signed in, and Playwright's Chromium. Run it from an up-to-date `main`:

```console
zeroshot run --title "…" --profile local:caltrip --input task.json --worktree
```

## Rules, each paid for by a failed run

- **The gate is what "green" means.** One that skipped the browser checks passed trees that reviewers then rejected.
- **Suites run in scripts, one at a time.** Two reviewers running the browser suite at once took 15 minutes and made a flake.
- **Nobody approves a tool call.** What a node needs is in its `--settings` in `build_profile.py`. Those merge with the machine's own rules and a deny always wins, so deny what a node must not do. Without `--settings`, a machine with no permission rules runs the node with every check bypassed.
- **Rules are not a sandbox.** `node` can open any file, and `grep -r` can read a `.env`. Use `--worktree`: it holds committed files only, so there is no `.env` in it.
- **A refusal is reported, a red check is repaired.** Neither is "verified".
- **Try a model and effort before a long run.** Zeroshot does not check the pair; a refused one fails when its node starts.
