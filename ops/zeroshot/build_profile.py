#!/usr/bin/env python3
"""Build caltrip.profile.json from a base "Software change" profile.

    python3 ops/zeroshot/build_profile.py [BASE.json]

BASE is a profile in the editor's export shape ({name, graph, runtime}); it
defaults to software-change.base.json beside this script. Re-run with a fresh
export from Profiles -> default -> download to rebase the edits onto it.
"""
import copy
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent
STRING = {"required": True, "type": {"kind": "string"}}

PLANNER_INSTRUCTIONS = (
    "Plan the requested software change; do not implement it. Read the task, then the "
    "repository's guidance (CLAUDE.md, AGENTS.md, docs/roadmap.md and any brief or spec the "
    "task names) and the code the change touches. Do not modify, create or delete any file in "
    "the workspace, and do not commit: delivery runs `git add --all`. Return `plan` as concise "
    "Markdown: the goal in one or two sentences; the files and modules to change and why; "
    "ordered implementation steps sized as commits; the tests and checks to add or run (pnpm "
    "build, pnpm check, pnpm qa:browser for UI, pnpm live:test for services/live); risks, open "
    "questions and anything out of scope. Name real paths and symbols you verified in the "
    "repository. If the task is ambiguous, state the reading you chose and why. Keep the plan "
    "proportionate to the task."
)
WORKER_SUFFIX = (
    " The `plan` input is the implementation plan written before the first round: follow it "
    "unless the repository or current feedback contradicts it, and say in reviewContext where "
    "you deviated and why."
)
PLANNER = {
    "attempts": 1,
    "kind": "step",
    "name": "planner",
    # A worker label names one contract per graph, so the planner cannot share the
    # software-worker label: admission rejects the reuse with a different input and output.
    "worker": "caltrip.agent.planner@1",
    "input": {"kind": "record", "fields": {"task": copy.deepcopy(STRING)}},
    "inputBindings": [{"target": ["task"], "value": {"path": ["task"], "source": "state"}}],
    "output": {"kind": "record", "fields": {"plan": copy.deepcopy(STRING)}},
    "writeBindings": [
        {"target": ["plan"], "value": {"channel": "out", "node": "planner", "path": ["plan"]}}
    ],
    "instructions": PLANNER_INSTRUCTIONS,
}

CLAUDE_AUTH = {"claude": ["CLAUDE_CODE_OAUTH_TOKEN"]}
RUNTIME_NODES = {
    "planner": {"kind": "agent", "model": "claude-fable-5-2", "effort": "medium",
                "connections": CLAUDE_AUTH},
    "worker": {"kind": "agent", "model": "claude-opus-5-5", "effort": "high",
               "connections": CLAUDE_AUTH},
    "code": {"kind": "agent", "model": "claude-opus-5-5", "effort": "max",
             "connections": CLAUDE_AUTH},
}


def nodes(node):
    yield node
    for child in node.get("children", []):
        yield from nodes(child)
    for branch in node.get("branches", []):
        yield from nodes(branch.get("node", branch))
    for key in ("body", "otherwise"):
        if isinstance(node.get(key), dict) and "kind" in node[key]:
            yield from nodes(node[key])

ACCEPTANCE_OPENING_END = "Use reviewContext as setup hints, not proof."
REVIEWER_OPENING = (
    "You are the only reviewer of this change. First check the explicit requested behavior "
    "independently against the implementation, relevant test assertions and documentation. Then "
    "review the current change and affected callers, riskiest first. Trace contracts, state, "
    "errors, trust boundaries and resource use. Construct concrete failure scenarios, then try "
    "to disprove them through callers, guards and tests. "
)
WORKER_REWORDS = [
    ("repair required fixes in the latest acceptanceFeedback and codeFeedback",
     "repair required fixes in the latest codeFeedback"),
    ("Both independent reviewers verify these responses",
     "The independent reviewer verifies these responses"),
]


def without_acceptance(path_lists):
    return [p for p in path_lists if p != ["acceptanceFeedback"]]


def drop_acceptance(root):
    """One reviewer instead of two: `code` takes over what only `acceptance` did.

    `acceptance` judged the task and wrote the pull request title and description and
    `phase.after`; `code` now does all of it, under its own worker label because its contract
    changed. `acceptanceFeedback` leaves the state, the worker's input and the promoted paths.
    """
    by_name = {n["name"]: n for n in nodes(root)}
    acceptance, code = by_name["acceptance"], by_name["code"]
    worker, reviews, result = by_name["worker"], by_name["reviews"], by_name["review_result"]

    # The acceptance instructions are its own opening plus the tail both reviewers share.
    opening, tail = acceptance["instructions"].split(ACCEPTANCE_OPENING_END)
    assert code["instructions"].endswith(ACCEPTANCE_OPENING_END + tail)
    pr_text = opening.split(". ", 1)[1]  # the title and description sentences
    code["instructions"] = REVIEWER_OPENING + pr_text + ACCEPTANCE_OPENING_END + tail
    code["worker"] = "caltrip.agent.reviewer@1"
    code["output"] = acceptance["output"]
    code["writeBindings"] = [
        {**b, "value": {**b["value"], "node": "code"}}
        for b in acceptance["writeBindings"]
        if b["target"] != ["acceptanceFeedback"]
    ] + code["writeBindings"]

    assert reviews["children"][0]["name"] == "parallel_reviews"
    reviews["children"][0] = code
    for branch in result["branches"]:
        guards = branch["when"]["guards"]
        branch["when"]["guards"] = [g for g in guards if g["value"]["name"] != "acceptance"]
        assert len(branch["when"]["guards"]) == len(guards) - 1

    del worker["input"]["fields"]["acceptanceFeedback"]
    worker["inputBindings"] = [b for b in worker["inputBindings"] if b["target"] != ["acceptanceFeedback"]]
    for old, new in WORKER_REWORDS:
        assert old in worker["instructions"]
        worker["instructions"] = worker["instructions"].replace(old, new)
    for node in nodes(root):
        if "promotedStatePaths" in node:
            node["promotedStatePaths"] = without_acceptance(node["promotedStatePaths"])
        if node.get("state", {}).get("kind") == "record":
            node["state"]["fields"].pop("acceptanceFeedback", None)


def build(base):
    doc = copy.deepcopy(base)
    doc["name"] = "caltrip"
    root = doc["graph"]["root"]
    drop_acceptance(root)
    for node in nodes(root):
        if node.get("state", {}).get("kind") == "record":
            node["state"]["fields"]["plan"] = copy.deepcopy(STRING)
    worker = next(n for n in nodes(root) if n["name"] == "worker")
    worker["input"]["fields"]["plan"] = copy.deepcopy(STRING)
    worker["inputBindings"].append(
        {"target": ["plan"], "value": {"path": ["plan"], "source": "state"}}
    )
    worker["instructions"] += WORKER_SUFFIX
    root["children"].insert(0, copy.deepcopy(PLANNER))
    runtime = doc["runtime"]
    runtime["harness"], runtime["provider"] = "claude", "anthropic"
    del runtime["nodes"]["acceptance"]
    for name, binding in RUNTIME_NODES.items():
        runtime["nodes"][name] = copy.deepcopy(binding)
    return doc


if __name__ == "__main__":
    base_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "software-change.base.json"
    out = build(json.loads(base_path.read_text()))
    (HERE / "caltrip.profile.json").write_text(json.dumps(out, indent=2) + "\n")
