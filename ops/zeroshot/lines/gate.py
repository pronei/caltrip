#!/usr/bin/env python3
"""The gate of the Lines run: `pnpm build && pnpm check`, as a Zeroshot script verifier.

Zeroshot runs it with the run's workspace as the working folder, a small environment and the
node's input on stdin. It answers with one JSON object on stdout and always exits 0: a red
build is a verdict, not a crash. The verdict goes to the stage's writers as `gateFeedback`.
"""
import json
import os
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
# The last build is the one CI's e2e job makes, so the reviewers who run next find apps/web/dist/
# ready for `pnpm e2e` and `pnpm qa:browser` and do not build at the same time as each other.
E2E = {"PUBLIC_E2E": "1", "PUBLIC_LIVE_URL": "http://live.test"}
STEPS = [
    (["pnpm", "install", "--frozen-lockfile"], {}),
    (["pnpm", "build"], {}),
    (["pnpm", "check"], {}),
    (["pnpm", "build"], E2E),
]
TAIL_LINES, TAIL_CHARS = 80, 6000
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def answer(verdict, message):
    print(json.dumps({"output": None, "signals": {"verdict": verdict}, "diagnostic": {"message": message}}))
    sys.exit(0)


def main():
    sys.stdin.read()
    env = dict(os.environ)
    # Script nodes get a small environment: name where this Mac keeps node, pnpm and git.
    env["PATH"] = os.pathsep.join(
        ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin", env.get("PATH", "")]
    )
    env.pop("CI", None)
    for step, extra in STEPS:
        said = " ".join([f"{k}={v}" for k, v in extra.items()] + step)
        print(json.dumps({"event": "progress", "message": said}), file=sys.stderr, flush=True)
        try:
            done = subprocess.run(
                step, cwd=ROOT, env={**env, **extra}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace"
            )
        except OSError as error:
            answer("rejected", f"The gate could not start `{said}`: {error}. This is the machine, not the change.")
        if done.returncode != 0:
            lines = ANSI.sub("", done.stdout).rstrip().splitlines()[-TAIL_LINES:]
            tail = "\n".join(lines)[-TAIL_CHARS:]
            answer(
                "rejected",
                f"Required fixes: `{said}` failed (exit {done.returncode}) on the stage's tree. "
                f"Its last lines:\n{tail}",
            )
    answer(
        "accepted",
        "`pnpm build && pnpm check` passed on this tree. apps/web/dist/ is now the build CI's e2e job makes "
        "(PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test): run `pnpm --filter @caltrip/web e2e` and "
        "`pnpm qa:browser` against it without building.",
    )


if __name__ == "__main__":
    main()
