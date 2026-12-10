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
    "acceptance": {"kind": "agent", "lane": {"harness": "antigravity", "provider": "google"},
                   "model": "gemini-4-neon", "effort": "xhigh",
                   "connections": {"google": ["GEMINI_API_KEY"]}},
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


def build(base):
    doc = copy.deepcopy(base)
    doc["name"] = "caltrip"
    root = doc["graph"]["root"]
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
    for name, binding in RUNTIME_NODES.items():
        runtime["nodes"][name] = copy.deepcopy(binding)
    return doc


if __name__ == "__main__":
    base_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "software-change.base.json"
    out = build(json.loads(base_path.read_text()))
    (HERE / "caltrip.profile.json").write_text(json.dumps(out, indent=2) + "\n")
