#!/usr/bin/env python3
"""Build the Lines run's graph and runtime plan from instructions.md.

    python3 ops/zeroshot/lines/build_graph.py            # graph.json, runtime.json beside this script
    python3 ops/zeroshot/lines/build_graph.py --trial DIR  # a two-stage toy of the same shape, into DIR

Five stages in order, each a loop: its writers (one, or two at once), a script gate, then two
reviewers at once; the loop ends when the gate and both reviewers accept the same tree, and a
stage that runs out of rounds fails the run. There is no delivery node. The trial builds the
same structure with small models and a gate of its own, to try the plumbing in a scratch
repository before a long run.
"""
import copy
import json
import os
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).parent
ROUNDS = 10      # review rounds a stage
GATE_TRIES = 5   # tries at a green gate inside each round

STR = {"type": {"kind": "string"}, "required": True}
PHASE = {
    "type": {"kind": "record", "fields": {"after": {"type": {"kind": "enum", "values": ["accepted", "rejected"]}, "required": False}}},
    "required": True,
}
NOTHING = {"type": {"kind": "array", "items": {"kind": "null"}}, "required": True}
ERRORS = ["crash", "malformed", "refusal", "timeout"]

CLAUDE = {"harness": "claude", "provider": "anthropic"}
NEON = {"harness": "antigravity", "provider": "google"}
# Extra arguments for `agy` on the Neon nodes, none by default: in the trial of 2026-12-13 a Neon
# writer wrote files, ran a shell and committed without any. If a Neon node ever fails at a refused
# tool call, LINES_NEON_ARGS='["<flag>"]' adds an argument for one build of the plan.
NEON_ARGS = json.loads(os.environ.get("LINES_NEON_ARGS", "[]"))
# agy 1.5.30 offers gemini-4-neon at low, medium, high and xhigh, and refuses max: the first run
# (01a27295-f0aa-7ad0-8240-c9324a86a076) failed at its first Neon node for asking for it.
MODELS = {
    "planner": {"model": "claude-fable-5-2", "effort": "high"},
    "claude_writer": {"model": "claude-opus-5-5", "effort": "high", "sessionScope": "node_instance"},
    # Part B's writer and the acceptance review were Neon until 2026-12-13: its quota ran out inside
    # stage 1 (run 01a272ab-6483-77a1-8328-214d1d658c3b), and the owner moved both to Opus at xhigh.
    "neon_writer": {"model": "claude-opus-5-5", "effort": "xhigh", "sessionScope": "node_instance"},
    "code": {"model": "claude-opus-5-5", "effort": "max"},
    "acceptance": {"model": "claude-opus-5-5", "effort": "xhigh"},
}
TRIAL_MODELS = {
    "planner": {"model": "claude-haiku-5-5", "effort": "low"},
    "claude_writer": {"model": "claude-haiku-5-5", "effort": "low", "sessionScope": "node_instance"},
    "neon_writer": {"lane": NEON, "model": "gemini-4-neon", "effort": "low", "sessionScope": "node_instance",
                    "harnessConfig": {"args": NEON_ARGS}},
    "code": {"model": "claude-haiku-5-5", "effort": "low"},
    "acceptance": {"lane": NEON, "model": "gemini-4-neon", "effort": "low", "harnessConfig": {"args": NEON_ARGS}},
}
GATE = {"kind": "script", "command": ["python3", "ops/zeroshot/lines/gate.py"], "connections": {}}


def blocks(name="instructions.md"):
    """The fenced `text` blocks of instructions.md, by the heading they sit under."""
    found = {}
    for part in (HERE / name).read_text().split("\n## ")[1:]:
        heading, body = part.split("\n", 1)
        found[heading.strip()] = re.findall(r"```text\n(.*?)\n```", body, re.S)
    return found


def stages():
    text = blocks()
    lines = text["Stage lines"]
    claude, neon, review, mixed = lines[0].split("\n"), lines[1].split("\n"), lines[2].split("\n"), lines[3]
    assert len(claude) == 5 and len(neon) == 2 and len(review) == 5
    shared = {
        "planner": text["Planner"][0],
        "claude": text["Claude writer (after its stage line)"][0],
        "neon": text["Neon writer (after its stage line)"][0],
        "code": text["Code review (after its stage line)"][0],
        "acceptance": text["Acceptance review (after its stage line)"][0],
    }
    neon_at = {1: neon[0], 4: neon[1]}
    out = []
    for n in range(1, 6):
        two = n in neon_at
        out.append({
            "n": n,
            "claude": f"{claude[n - 1]} {shared['claude']}",
            "neon": f"{neon_at[n]} {shared['neon']}" if two else None,
            "code": f"{review[n - 1]} {mixed + ' ' if two else ''}{shared['code']}",
            "acceptance": f"{review[n - 1]} {shared['acceptance']}",
        })
    return shared["planner"], out


def trial_stages():
    rules = (" Work only in the current folder. Commit your own files by name. Return reviewContext: what you did, in a"
             " sentence. An empty phase means do the work; phase.after set means repair what gateFeedback, codeFeedback"
             " and acceptanceFeedback ask of your part, and if nothing is yours, change nothing and say so.")
    check = (" Read the files and decide. Accept when the stage's files are as its lines say; otherwise reject with"
             " 'Required fixes:' and the file. Change no file.")
    return "Return `plan`: one sentence for each stage of the task. Change no file.", [
        {"n": 1,
         "claude": "Stage 1, part A: create a.txt holding the single line A; and when gateFeedback asks for c.txt, create it too." + rules,
         "neon": "Stage 1, part B: create b.txt holding the single line B, then run `ls` in a shell and name what it listed in reviewContext." + rules,
         "code": "Stage 1: a.txt holds A, b.txt holds B, c.txt holds C." + check,
         "acceptance": "Stage 1: a.txt holds A, b.txt holds B, c.txt holds C." + check},
        {"n": 2,
         "claude": "Stage 2: append the line D to a.txt." + rules,
         "neon": None,
         "code": "Stage 2: a.txt holds two lines, A then D." + check,
         "acceptance": "Stage 2: a.txt holds two lines, A then D." + check},
    ]


def fields(stage_list):
    f = {"task": STR, "plan": STR, "continueItems": NOTHING}
    for s in stage_list:
        n = s["n"]
        f[f"phase_s{n}"] = PHASE
        for name in ("gateFeedback", "codeFeedback", "acceptanceFeedback", "reviewContext"):
            f[f"{name}_s{n}"] = STR
        if s["neon"] and s["claude"]:
            f[f"reviewContextB_s{n}"] = STR
    return f


def build(planner_text, stage_list, rounds, gate_tries, rounds_at=None):
    all_fields = fields(stage_list)

    def state():
        return {"kind": "record", "fields": copy.deepcopy(all_fields)}

    def record(**named):
        return {"kind": "record", "fields": {k: copy.deepcopy(v) for k, v in named.items()}}

    def read(target, path):
        return {"target": [target], "value": {"source": "state", "path": [path]}}

    def failed(name):
        return {"kind": "in", "value": {"name": name, "source": "error", "field": None}, "labels": ERRORS}

    def accepted(name):
        return {"kind": "in", "value": {"name": name, "source": "signal", "field": "verdict"}, "labels": ["accepted"]}

    def fail(name):
        return {"kind": "fail", "name": name, "reason": name}

    def carry_on(name):
        # A choice needs a node on every path; a map over the empty list is the one that does nothing.
        return {"kind": "map", "name": name, "state": state(), "body": fail(f"{name}_invalid"),
                "over": {"source": "state", "path": ["continueItems"]}, "maxItems": 1, "promotedStatePaths": []}

    def writer(name, text, n, context):
        return {
            "kind": "step", "name": name, "worker": f"caltrip.agent.{name.replace('_', '-').lower()}@1", "instructions": text,
            "input": record(task=STR, plan=STR, phase=PHASE, gateFeedback=STR, codeFeedback=STR, acceptanceFeedback=STR),
            "output": record(reviewContext=STR),
            "inputBindings": [read("task", "task"), read("plan", "plan"), read("phase", f"phase_s{n}"),
                              read("gateFeedback", f"gateFeedback_s{n}"), read("codeFeedback", f"codeFeedback_s{n}"),
                              read("acceptanceFeedback", f"acceptanceFeedback_s{n}")],
            "writeBindings": [{"value": {"node": name, "channel": "out", "path": ["reviewContext"]}, "target": [context]}],
            "attempts": 1,
        }

    def verifier(name, text, inputs, writes):
        node = {
            "kind": "verifier", "name": name, "worker": f"caltrip.verifier.{name.replace('_', '-').lower()}@1",
            "input": record(**{target: STR for target, _ in inputs}), "output": {"kind": "null"},
            "inputBindings": [read(target, path) for target, path in inputs],
            "writeBindings": [{"value": {"node": name, "channel": channel, "path": [field]}, "target": target}
                              for channel, field, target in writes],
            "attempts": 2, "signals": {"verdict": ["accepted", "rejected"]},
            "diagnostic": record(message=STR),
        }
        if text:
            node["instructions"] = text
        return node

    def stage(s):
        n, two = s["n"], bool(s["neon"]) and bool(s["claude"])
        phase, gate_fb, code_fb, acc_fb = f"phase_s{n}", f"gateFeedback_s{n}", f"codeFeedback_s{n}", f"acceptanceFeedback_s{n}"
        context, context_b = f"reviewContext_s{n}", f"reviewContextB_s{n}"
        kept = [[phase], [gate_fb], [code_fb], [acc_fb]]
        reviewed = [[phase], [code_fb], [acc_fb]]
        gate, code, acceptance = f"gate_s{n}", f"code_s{n}", f"acceptance_s{n}"

        if two:
            a, b = f"writerA_s{n}", f"writerB_s{n}"
            writers = {"kind": "par", "name": f"writers_s{n}", "state": state(),
                       "branches": [writer(a, s["claude"], n, context), writer(b, s["neon"], n, context_b)],
                       "promotedStatePaths": [[context], [context_b]], "join": {"kind": "all"}}
            writer_failed = {"kind": "any", "guards": [failed(a), failed(b)]}
        else:
            a = f"writer_s{n}"
            writers = writer(a, s["claude"] or s["neon"], n, context)
            writer_failed = failed(a)

        seen = [("task", "task"), ("plan", "plan"), ("reviewContext", context)]
        contexts = [[context]]
        if two:
            seen.append(("reviewContextB", context_b))
            contexts.append([context_b])
        seen.append(("gateFeedback", gate_fb))
        built = [[phase], [gate_fb]] + contexts

        # Inside each review round: write or repair until the gate is green. A loop may end only on a
        # verifier that runs in every pass, so the gate has a loop of its own and the reviewers the outer one.
        gate_loop = {
            "kind": "loop", "name": f"gate{n}_loop", "state": state(), "maxIterations": gate_tries, "promotedStatePaths": built,
            "until": {"kind": "any", "guards": [accepted(gate), failed(gate)]},
            "body": {"kind": "seq", "name": f"build_s{n}", "state": state(), "promotedStatePaths": built,
                     "children": [
                         writers,
                         {"kind": "choice", "name": f"writers_result_s{n}", "state": state(),
                          "promotedStatePaths": [[phase], [gate_fb]],
                          "branches": [{"when": writer_failed, "node": fail(f"writer_failed_s{n}")}],
                          "otherwise": verifier(gate, None, [("task", "task")],
                                                [("signal", "verdict", [phase, "after"]),
                                                 ("diagnostic", "message", [gate_fb])])},
                     ]},
        }
        reviews = {
            "kind": "seq", "name": f"reviews_s{n}", "state": state(), "promotedStatePaths": reviewed,
            "children": [
                {"kind": "par", "name": f"parallel_reviews_s{n}", "state": state(), "join": {"kind": "all"},
                 "promotedStatePaths": reviewed,
                 "branches": [
                     verifier(acceptance, s["acceptance"], seen,
                              [("signal", "verdict", [phase, "after"]), ("diagnostic", "message", [acc_fb])]),
                     verifier(code, s["code"], seen, [("diagnostic", "message", [code_fb])]),
                 ]},
                {"kind": "choice", "name": f"review_result_s{n}", "state": state(), "promotedStatePaths": [],
                 "branches": [{"when": {"kind": "any", "guards": [failed(acceptance), failed(code)]},
                               "node": fail(f"review_failed_s{n}")}],
                 "otherwise": carry_on(f"reviewed_s{n}")},
            ],
        }
        loop = {
            "kind": "loop", "name": f"stage{n}_loop", "state": state(), "maxIterations": (rounds_at or {}).get(n, rounds), "promotedStatePaths": kept,
            "until": {"kind": "all", "guards": [accepted(acceptance), accepted(code)]},
            "body": {"kind": "seq", "name": f"round_s{n}", "state": state(), "promotedStatePaths": kept,
                     "children": [
                         gate_loop,
                         {"kind": "choice", "name": f"gate_result_s{n}", "state": state(), "promotedStatePaths": reviewed,
                          "branches": [
                              {"when": failed(gate), "node": fail(f"gate_failed_s{n}")},
                              {"when": {"kind": "in", "value": {"name": f"gate{n}_loop", "source": "group", "field": "terminated"},
                                        "labels": ["exhausted"]},
                               "node": fail(f"stage{n}_gate_never_green")},
                          ],
                          "otherwise": reviews},
                     ]},
        }
        after = {
            "kind": "choice", "name": f"stage{n}_result", "state": state(), "promotedStatePaths": [],
            "branches": [{"when": {"kind": "in", "value": {"name": f"stage{n}_loop", "source": "group", "field": "terminated"},
                                   "labels": ["exhausted"]},
                          "node": fail(f"stage{n}_attempts_exhausted")}],
            "otherwise": carry_on(f"stage{n}_accepted"),
        }
        return [loop, after]

    planner = {
        "kind": "step", "name": "planner", "worker": "caltrip.agent.planner@1", "instructions": planner_text,
        "input": record(task=STR), "output": record(plan=STR),
        "inputBindings": [read("task", "task")],
        "writeBindings": [{"value": {"node": "planner", "channel": "out", "path": ["plan"]}, "target": ["plan"]}],
        "attempts": 1,
    }
    # With no planner text the plan comes in with the task: a run that picks up after an earlier one.
    children = [planner,
                {"kind": "choice", "name": "planner_result", "state": state(), "promotedStatePaths": [],
                 "branches": [{"when": failed("planner"), "node": fail("planner_failed")}],
                 "otherwise": carry_on("planned")}] if planner_text else []
    for s in stage_list:
        children += stage(s)
    children.append({"kind": "succeed", "name": "done", "output": {"kind": "null"}, "bindings": []})
    return {
        "profile": "openengine.graph.full/v1",
        "initialInput": record(task=STR) if planner_text else record(task=STR, plan=STR),
        "policy": {"policy": "policy.native-v2@1", "default": "deny"},
        "root": {"kind": "seq", "name": "run", "state": state(), "children": children, "promotedStatePaths": []},
    }


def runtime(stage_list, models, gate, planner=True):
    def agent(kind):
        binding = {"kind": "agent", **copy.deepcopy(models[kind])}
        if not binding.get("harnessConfig", {"args": [1]})["args"]:
            del binding["harnessConfig"]
        return binding

    nodes = {"planner": agent("planner")} if planner else {}
    for s in stage_list:
        n = s["n"]
        if s["neon"] and s["claude"]:
            nodes[f"writerA_s{n}"] = agent("claude_writer")
            nodes[f"writerB_s{n}"] = agent("neon_writer")
        else:
            nodes[f"writer_s{n}"] = agent("claude_writer" if s["claude"] else "neon_writer")
        nodes[f"gate_s{n}"] = copy.deepcopy(gate)
        nodes[f"code_s{n}"] = agent("code")
        nodes[f"acceptance_s{n}"] = agent("acceptance")
    return {**CLAUDE, "nodes": nodes}


def write(folder, graph, plan):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "graph.json").write_text(json.dumps(graph, indent=1) + "\n")
    (folder / "runtime.json").write_text(json.dumps(plan, indent=2) + "\n")


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--trial":
        planner_text, stage_list = trial_stages()
        gate = {"kind": "script", "command": ["python3", "gate.py"], "connections": {}}
        write(pathlib.Path(sys.argv[2]), build(planner_text, stage_list, 3, 3), runtime(stage_list, TRIAL_MODELS, gate))
    elif len(sys.argv) > 2 and sys.argv[1] == "--from":
        # The stages from this one on, with no planner: `plan` is given beside `task` in the input.
        first = int(sys.argv[2])
        _, stage_list = stages()
        stage_list = [s for s in stage_list if s["n"] >= first]
        write(HERE / f"from-stage-{first}", build(None, stage_list, ROUNDS, GATE_TRIES),
              runtime(stage_list, MODELS, GATE, planner=False))
    elif len(sys.argv) > 1 and sys.argv[1] == "--owner-review":
        # Two stages after the Lines run: the owner's points on Opus, then visual polish on Neon by API key.
        text, more = blocks(), blocks("owner-review.md")
        writers, reviewers = more["Stage lines"][0].split("\n"), more["Stage lines"][1].split("\n")
        code, acceptance = text["Code review (after its stage line)"][0], text["Acceptance review (after its stage line)"][0]
        stage_list = [
            {"n": 1, "claude": f"{writers[0]} {more['Claude writer (after its stage line)'][0]}", "neon": None,
             "code": f"{reviewers[0]} {code}", "acceptance": f"{reviewers[0]} {acceptance}"},
            {"n": 2, "claude": None, "neon": f"{writers[1]} {more['Polish writer (after its stage line)'][0]}",
             "code": f"{reviewers[1]} {code}", "acceptance": f"{reviewers[1]} {acceptance}"},
        ]
        models = {**MODELS, "neon_writer": {"lane": NEON, "model": "gemini-4-neon", "effort": "xhigh",
                                            "sessionScope": "node_instance",
                                            "connections": {"google": ["GEMINI_API_KEY"]}}}
        write(HERE / "owner-review", build(None, stage_list, ROUNDS, GATE_TRIES, rounds_at={2: 3}),
              runtime(stage_list, models, GATE, planner=False))
    else:
        planner_text, stage_list = stages()
        write(HERE, build(planner_text, stage_list, ROUNDS, GATE_TRIES), runtime(stage_list, MODELS, GATE))
