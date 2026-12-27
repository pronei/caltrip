#!/usr/bin/env python3
"""Build caltrip.profile.json: Zeroshot's "Software change" graph with Caltrip's own nodes.

    python3 ops/zeroshot/build_profile.py              # caltrip.profile.json beside this script
    python3 ops/zeroshot/build_profile.py --split DIR  # and DIR/graph.json, DIR/runtime.json for the CLI

The base, software-change.base.json, holds `zeroshot template show software-change --pr` under
`graph`. To follow a new CLI, replace that graph, run this and read the diff.
"""
import copy
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent
STRING = {"required": True, "type": {"kind": "string"}}
ERRORS = ["crash", "malformed", "refusal", "timeout"]

# --- What each agent is told -------------------------------------------------------------------

HEADLESS = (
    " Nobody is there to approve a tool call: one that is not allowed is refused. Run plain commands from the "
    "workspace root, one at a time: no `VAR=value` in front, no `cd dir &&`, no `lsof` or `curl localhost` (every "
    "script picks its own port), nothing outside the workspace. Never open a `.env` file."
)
PLANNER = (
    "Plan the requested software change; do not implement it. Read the task, then the repository's guidance "
    "(CLAUDE.md, docs/roadmap.md and any issue, brief or spec the task names) and the code the change touches. "
    "Return `plan` as concise Markdown: the goal in one or two sentences; the files and modules to change and why; "
    "ordered steps; the tests to add; for visual work, the boards under docs/design/ it must match; risks, open "
    "questions and what is out of scope. Name real paths and symbols you verified in the repository. If the task is "
    "ambiguous, state the reading you chose and why. Keep the plan proportionate to the task." + HEADLESS
)
WORKER = (
    " The `plan` input was written before the first round: follow it unless the repository or current feedback "
    "contradicts it, and say in reviewContext where you deviated and why."
    " Checks: use `pnpm verify:quick` while you work. When you return, a script runs `pnpm verify` on your tree, and "
    "no reviewer sees it until that is green; after the reviews a script runs the full `pnpm e2e`. A red check is "
    "repaired, never documented, skipped, weakened or explained away, even one that looks unrelated: find out why it "
    "is red on this tree. gateFeedback holds the latest script check. When it opens with 'Required fixes:' repair that "
    "first; review feedback beside it is from an earlier tree, so make sure its fixes are still in."
    " Honest outcome: say a check passed only if you ran it on the final tree and saw it pass. Name every refused "
    "tool call and missing tool in reviewContext, with the exact command. If a refusal, a missing tool or this machine "
    "keeps you from doing something the task requires, stop and return it in `blocked`: what you needed, the exact "
    "command and the refusal. That ends the run so a person can fix it. Otherwise return `blocked` as an empty string."
    + HEADLESS
)
CODE = (
    "Review this change by reading it. Two questions, in this order. First, acceptance: is the task as asked met? List "
    "each explicit requirement of the task and check it independently against the implementation, the test assertions "
    "and the documentation; an unmet one is a rejection, however sound the code. Second, the code: read the whole diff "
    "and the affected callers, riskiest first. Trace contracts, state, errors, trust boundaries and resource use. "
    "Construct concrete failure scenarios, then try to disprove them through callers, guards and tests. A change that "
    "weakens a check, a test, a script or a permission without the task asking for it is a material defect. Another "
    "reviewer judges the pictures; leave appearance to it. Do not run the build, check, e2e or `qa:browser`: "
    "gateFeedback says what a script ran and saw pass on this exact tree, and the full browser suite runs after you. To "
    "confirm a defect you already suspect, you may run one test file, for example `pnpm --filter @caltrip/web exec "
    "vitest run test/plan.test.ts` or `pnpm --filter @caltrip/web exec playwright test e2e/clock.spec.ts`. You cannot "
    "edit files. "
)
LOOK = (
    "Judge how this change looks; another reviewer judges the code. Start with `git status` and `git diff --stat` "
    "against the base. If the change touches no page, component, style, font, icon or picture the site ships, accept at "
    "once and say so in one sentence. Otherwise open, with the Read tool, the pictures `qa:browser` kept in "
    "apps/web/qa-output/ for the pages the change reaches (named by route, width, theme; `-nojs` is the page without "
    "script), at 390 and 1440, light and dark, and the design the task names under docs/design/ (the pictures of its "
    "boards and its README). Compare layout, spacing, type, colour, states and copy, and look for text that is cut, "
    "overlapping or too faint, and for a theme or width that was forgotten. When the task names no design, judge "
    "against CLAUDE.md's component rules and the pages around it. Reject only what a rider would see and the change "
    "caused, or a visible part of the task or its boards that is missing. For each, name the picture, what is wrong "
    "and what it should be. Say which pictures you opened, and list as a gap any state or page no picture shows; a gap "
    "alone is not a rejection. Motion cannot be judged from a picture: say so. Run no build, check or test; you cannot "
    "edit files. Use 'Required fixes:' only when rejecting; label other notes 'Advisory:'." + HEADLESS
)

# --- What each agent may do --------------------------------------------------------------------
# Claude Code merges these with the user's and the project's own rules, and a deny wins over an
# allow from anywhere. So what a node must not do is denied here, not just left out.


def bash(*patterns):
    return [f"Bash({p})" for p in patterns]


GIT_READS = bash("git status *", "git diff *", "git log *", "git show *", "git blame *", "git grep *",
                 "git ls-files *", "git rev-parse *", "git merge-base *")
NOBODY = [
    "Read(//**/.env)", "Read(//**/.env.*)", "Edit(//**/.env)", "Edit(//**/.env.*)", *bash("*/.env*", "* .env*"),
    "WebFetch", "WebSearch", "mcp__*",
    # Delivery owns commits and pushes.
    *bash("git add *", "git commit *", "git push *", "git pull *", "git merge *", "git rebase *", "git reset *",
          "git restore *", "git checkout *", "git switch *", "git stash *", "git clean *", "git rm *", "git mv *",
          "git apply *", "git am *", "git cherry-pick *", "git revert *", "git tag *", "git config *", "git remote *",
          "git worktree *", "git update-ref *", "git -C *", "git -c *"),
    *bash("npx *", "pnpm dlx *", "pnpm publish *"),
]
NO_EDITS = ["Edit", "Write", "NotebookEdit", "Edit(//**)"]
NO_PROGRAMS = bash("pnpm *", "node *", "go *")
# `code` may run one test file; every pnpm script, and a test runner with no file named, is refused.
NO_SUITES = bash(
    "node *", "go *", "pnpm verify*", "pnpm build*", "pnpm check*", "pnpm test*", "pnpm e2e*", "pnpm qa:browser*",
    "pnpm ds:build*", "pnpm design:shots*", "pnpm tokens*", "pnpm dev*", "pnpm live:dev*", "pnpm live:test*", "pnpm run *", "pnpm -r *",
    "pnpm --recursive *", "pnpm install*", "pnpm i *", "pnpm add *", "pnpm remove *", "pnpm update *",
    "pnpm * build", "pnpm * check", "pnpm * test", "pnpm * e2e", "pnpm * e2e/", "pnpm * qa:browser*", "pnpm * vitest",
    "pnpm * vitest run",
)
PERMISSIONS = {
    "planner": {"defaultMode": "dontAsk", "allow": GIT_READS + bash("gh issue view *"),
                "deny": NOBODY + NO_EDITS + NO_PROGRAMS},
    # acceptEdits: file edits inside the workspace, and nowhere else. Not the script that judges it.
    "worker": {"defaultMode": "acceptEdits",
               "allow": GIT_READS + bash("pnpm *", "node *", "go *", "gofmt *"),
               "deny": NOBODY + ["Edit(ops/zeroshot/**)"] + bash("pnpm --filter @caltrip/data gtfs*")},
    "code": {"defaultMode": "dontAsk",
             "allow": GIT_READS + bash(*[f"pnpm --filter {p} exec vitest run *" for p in
                                         ("@caltrip/web", "@caltrip/ui", "@caltrip/data", "@caltrip/map-tools")],
                                       "pnpm --filter @caltrip/web exec playwright test *"),
             "deny": NOBODY + NO_EDITS + NO_SUITES},
    "look": {"defaultMode": "dontAsk", "allow": GIT_READS, "deny": NOBODY + NO_EDITS + NO_PROGRAMS},
}
MODELS = {
    "planner": ("claude-fable-5-2", "medium"),
    "worker": ("claude-opus-5-5", "high"),
    "code": ("claude-opus-5-5", "max"),
    "look": ("claude-fable-5-2", "medium"),
}


def runtime():
    nodes = {
        name: {"kind": "agent", "model": model, "effort": effort,
               "harnessConfig": {"args": ["--settings", json.dumps({"permissions": PERMISSIONS[name]})]}}
        for name, (model, effort) in MODELS.items()
    }
    nodes["gate"] = {"kind": "script", "command": ["python3", "ops/zeroshot/gate.py"]}
    nodes["full"] = {"kind": "script", "command": ["python3", "ops/zeroshot/gate.py", "--full"]}
    nodes["deliver"] = {"kind": "git_delivery"}
    # No connections: a local run uses the machine's own `claude` and `gh` logins.
    return {"harness": "claude", "provider": "anthropic", "nodes": nodes}


# --- The graph ---------------------------------------------------------------------------------

LOOP_STATE = [["codeFeedback"], ["lookFeedback"], ["gateFeedback"], ["phase"], ["deliveryFeedback"]]


def walk(node):
    yield node
    for child in node.get("children", []) + node.get("branches", []):
        yield from walk(child.get("node", child))
    for key in ("body", "otherwise"):
        if isinstance(node.get(key), dict):
            yield from walk(node[key])


def replace(text, old, new):
    assert text.count(old) == 1, f"the base no longer says: {old}"
    return text.replace(old, new)


def read(field):
    return {"target": [field], "value": {"source": "state", "path": [field]}}


def write(node, channel, field, *target):
    return {"target": list(target), "value": {"node": node, "channel": channel, "path": [field]}}


def on(node, source, *labels):
    return {"kind": "in", "labels": list(labels),
            "value": {"name": node, "source": source, "field": "verdict" if source == "signal" else None}}


def strings(*names):
    return {"kind": "record", "fields": {n: copy.deepcopy(STRING) for n in names}}


def fail(name):
    return {"kind": "fail", "name": name, "reason": name}


def build(base):
    root = copy.deepcopy(base["graph"]["root"])
    by_name = {n["name"]: n for n in walk(root)}
    worker, code, acceptance = by_name["worker"], by_name["code"], by_name["acceptance"]
    parallel, result = by_name["parallel_reviews"], by_name["review_result"]

    # State: what the new nodes write, in every group's record.
    for node in walk(root):
        fields = node.get("state", {}).get("fields")
        if fields:
            del fields["acceptanceFeedback"]
            for name in ("plan", "blocked", "gateFeedback", "lookFeedback"):
                fields[name] = copy.deepcopy(STRING)
            fields["phase"]["type"]["fields"]["after"]["type"]["values"].append("blocked")
    state = copy.deepcopy(root["state"])
    for name in ("change_loop", "change_iteration", "worker_result", "reviews"):
        by_name[name]["promotedStatePaths"] = copy.deepcopy(LOOP_STATE)

    planner = {
        "kind": "step", "name": "planner", "worker": "caltrip.agent.planner@1", "attempts": 1, "instructions": PLANNER,
        "input": strings("task"), "inputBindings": [read("task")],
        "output": strings("plan"), "writeBindings": [write("planner", "out", "plan", "plan")],
    }

    # The worker: the plan and the scripts' feedback in, `blocked` out.
    worker["worker"] = "caltrip.agent.worker@1"
    for old, new in [
        ("latest acceptanceFeedback and codeFeedback", "latest gateFeedback, codeFeedback and lookFeedback"),
        ("Both independent reviewers verify", "The code reviewer verifies"),
        ("Prepare documented prerequisites and candidate builds for review; run relevant checks with reasonable effort. ", ""),
    ]:
        worker["instructions"] = replace(worker["instructions"], old, new)
    worker["instructions"] = worker["instructions"].rstrip() + WORKER
    taken = worker["input"]["fields"]
    del taken["acceptanceFeedback"]
    taken["phase"] = copy.deepcopy(state["fields"]["phase"])
    worker["inputBindings"] = [b for b in worker["inputBindings"] if b["target"] != ["acceptanceFeedback"]]
    for name in ("plan", "gateFeedback", "lookFeedback"):
        taken[name] = copy.deepcopy(STRING)
        worker["inputBindings"].append(read(name))
    worker["output"]["fields"]["blocked"] = copy.deepcopy(STRING)
    worker["writeBindings"].append(write("worker", "out", "blocked", "blocked"))

    # `code` takes over what only `acceptance` did: the task itself, the title and the description.
    opening, tail = acceptance["instructions"].split("Use reviewContext as setup hints, not proof.")
    tail = replace(tail, " Run relevant available checks with reasonable effort; report results and gaps.", "")
    code["instructions"] = (CODE + opening.split(". ", 1)[1] + "Use reviewContext as setup hints, not proof." + tail.rstrip()
                            + HEADLESS)
    code["worker"], code["output"] = "caltrip.agent.code-reviewer@1", acceptance["output"]
    code["writeBindings"] = [
        write("code", "signal", "verdict", "phase", "after"), write("code", "out", "title", "title"),
        write("code", "out", "description", "description"), write("code", "diagnostic", "message", "codeFeedback"),
    ]
    code["input"]["fields"]["gateFeedback"] = copy.deepcopy(STRING)
    code["inputBindings"].append(read("gateFeedback"))
    verdict = {"signals": code["signals"], "diagnostic": code["diagnostic"]}
    look = {
        "kind": "verifier", "name": "look", "worker": "caltrip.agent.look-reviewer@1", "attempts": 2, "instructions": LOOK,
        "input": strings("task", "reviewContext", "gateFeedback"),
        "inputBindings": [read("task"), read("reviewContext"), read("gateFeedback")],
        "output": {"kind": "null"}, "writeBindings": [write("look", "diagnostic", "message", "lookFeedback")],
        **copy.deepcopy(verdict),
    }
    parallel["branches"] = [code, look]
    parallel["promotedStatePaths"] = [["codeFeedback"], ["lookFeedback"], ["phase"], ["title"], ["description"]]

    def script(name):
        return {
            "kind": "verifier", "name": name, "worker": "caltrip.script.gate@1", "attempts": 1,
            "input": strings("blocked"), "inputBindings": [read("blocked")], "output": {"kind": "null"},
            "writeBindings": [write(name, "signal", "verdict", "phase", "after"),
                              write(name, "diagnostic", "message", "gateFeedback")],
            "signals": {"verdict": ["accepted", "blocked", "rejected"]}, "diagnostic": copy.deepcopy(code["diagnostic"]),
        }

    def again(name):
        """Go round the loop: a map over an empty list is the node that does nothing."""
        node = copy.deepcopy(by_name["review_retry"])
        node["name"], node["body"]["name"] = name, f"{name}_invalid"
        return node

    def checked(name, then):
        """Run a script; carry on only when it is green, and go straight back to the worker when it is red."""
        promoted = [["phase"], ["gateFeedback"], ["deliveryFeedback"]] + ([["codeFeedback"], ["lookFeedback"]] if name == "gate" else [])
        return {
            "kind": "seq", "name": f"{name}_check", "state": copy.deepcopy(state), "promotedStatePaths": promoted,
            "children": [script(name), {
                "kind": "choice", "name": f"{name}_result", "state": copy.deepcopy(state),
                "promotedStatePaths": copy.deepcopy(promoted),
                "branches": [
                    {"when": on(name, "error", *ERRORS), "node": fail(f"{name}_failed")},
                    {"when": on(name, "signal", "blocked"), "node": fail(f"{name}_blocked")},
                    {"when": on(name, "signal", "rejected"), "node": again(f"{name}_retry")},
                ],
                "otherwise": then,
            }],
        }

    failed, accepted = result["branches"]
    failed["when"] = {"kind": "any", "guards": [on("code", "error", *ERRORS), on("look", "error", *ERRORS)]}
    accepted["when"] = {"kind": "all", "guards": [on("code", "signal", "accepted"), on("look", "signal", "accepted")]}
    accepted["node"] = checked("full", accepted["node"])
    result["promotedStatePaths"] = [["deliveryFeedback"], ["phase"], ["gateFeedback"]]
    by_name["worker_result"]["otherwise"] = checked("gate", by_name["reviews"])
    root["children"].insert(0, planner)
    return {"name": "caltrip", "graph": {**base["graph"], "root": root}, "runtime": runtime()}


if __name__ == "__main__":
    profile = build(json.loads((HERE / "software-change.base.json").read_text()))
    (HERE / "caltrip.profile.json").write_text(json.dumps(profile, indent=2) + "\n")
    if sys.argv[1:2] == ["--split"]:
        folder = pathlib.Path(sys.argv[2])
        folder.mkdir(parents=True, exist_ok=True)
        for half in ("graph", "runtime"):
            (folder / f"{half}.json").write_text(json.dumps(profile[half], indent=2) + "\n")
