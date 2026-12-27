#!/usr/bin/env python3
"""The profile's script checks, as Zeroshot script verifiers.

    gate.py          pnpm install --frozen-lockfile, then pnpm verify
    gate.py --full   pnpm e2e, once the reviewers have accepted the tree

Zeroshot runs it with the run's workspace as the working folder, a small environment and the
node's input on stdin. It answers with one JSON object on stdout and exits 0 whatever happened:

    accepted   green; the message says exactly what ran, so nobody repeats it
    rejected   red; the message carries the failing step's last lines, for the worker
    blocked    nothing the worker can repair: it reported a blocker itself (`blocked` in the
               input), or this machine cannot start pnpm. The run ends there.
"""
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import time

ROOT = pathlib.Path.cwd()
MINUTES = 60
# (command, seconds before it is stopped). About four times what each should take on the slower machine.
GATE = [("pnpm install --frozen-lockfile", 10 * MINUTES), ("pnpm verify", 25 * MINUTES)]
FULL = [("pnpm e2e", 60 * MINUTES)]
PICTURES = ROOT / "apps/web/qa-output"
TAIL_LINES, TAIL_CHARS = 80, 6000
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def answer(verdict, message):
    print(json.dumps({"output": None, "signals": {"verdict": verdict}, "diagnostic": {"message": message}}))
    sys.exit(0)


def environment():
    env = dict(os.environ)
    home = pathlib.Path.home()
    first = [home / ".local/bin", home / ".local/go/bin", "/opt/homebrew/bin"]
    last = ["/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]
    inherited = [p for p in env.get("PATH", "").split(os.pathsep) if p]
    env["PATH"] = os.pathsep.join(dict.fromkeys([str(p) for p in first] + inherited + last))
    env["COREPACK_ENABLE_DOWNLOAD_PROMPT"] = "0"
    env.pop("CI", None)
    return env


def tail(text, lines=TAIL_LINES):
    return "\n".join(ANSI.sub("", text).rstrip().splitlines()[-lines:])[-TAIL_CHARS:]


def run(command, seconds, env):
    """(exit code or None when it ran out of time, everything it printed)"""
    process = subprocess.Popen(
        command.split(), cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True, errors="replace", start_new_session=True,
    )
    try:
        out, _ = process.communicate(timeout=seconds)
        return process.returncode, out
    except subprocess.TimeoutExpired:
        # `pnpm verify` gives each step a process group of its own and stops it on SIGTERM: ask before killing.
        for how in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(process.pid, how)
                out, _ = process.communicate(timeout=15)
                return None, out
            except (ProcessLookupError, subprocess.TimeoutExpired):
                continue
        return None, "(it did not stop when it was asked to)"


def said(command, env):
    try:
        return subprocess.run(command.split(), cwd=ROOT, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                              text=True, timeout=60).stdout.strip() or "unknown"
    except (OSError, subprocess.TimeoutExpired):
        return "unknown"


def main():
    full = "--full" in sys.argv[1:]
    try:
        given = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        given = {}
    blocked = given.get("blocked", "").strip() if isinstance(given, dict) else ""
    if blocked:
        answer("blocked", f"The worker reported that it was blocked, so nothing ran: {blocked}")

    env, started, ran = environment(), time.time(), []
    for command, seconds in FULL if full else GATE:
        print(json.dumps({"event": "progress", "message": command}), file=sys.stderr, flush=True)
        at = time.time()
        try:
            code, out = run(command, seconds, env)
        except OSError as error:
            answer("blocked", f"The gate could not start `{command}` on this machine: {error}. PATH was {env['PATH']}")
        if code != 0:
            how = f"was stopped after {seconds // 60} minutes" if code is None else f"failed (exit {code})"
            before = f" ({', '.join(ran)} passed before it.)" if ran else ""
            answer("rejected", f"Required fixes: `{command}` {how} on this tree.{before} Its last lines:\n{tail(out)}")
        ran.append(f"`{command}` in {time.time() - at:.0f} s")

    message = (
        f"Green. On this exact tree (HEAD {said('git rev-parse --short HEAD', env)} plus the working copy), with "
        f"node {said('node --version', env)}, these ran and passed: {', '.join(ran)}. Do not run them again."
    )
    if not full:
        kept = [p for p in PICTURES.glob("*.png") if p.stat().st_mtime >= started] if PICTURES.is_dir() else []
        message += (
            f" `pnpm verify` is one build, `pnpm check`, `pnpm qa:browser --no-js` and the core browser tests; the full "
            f"browser suite runs after the reviews. Its build is in apps/web/dist/, and qa:browser kept {len(kept)} "
            f"pictures and report.json in apps/web/qa-output/."
        )
    answer("accepted", f"{message} The last lines printed:\n{tail(out, 15)}")


if __name__ == "__main__":
    main()
