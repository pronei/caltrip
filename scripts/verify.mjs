#!/usr/bin/env node
// One meaning of "green" (CLAUDE.md › Runtime and commands). Runs the steps in order, prints each one's seconds, and
// stops at the first failure with the end of its output.
//   pnpm verify         the build, `pnpm check`, `pnpm qa:browser --no-js`, the @core browser tests: green before a PR
//   pnpm verify:quick   the build, `pnpm check`, `pnpm qa:browser`: after every change
// Options: --routes /plan/,/map/ (qa:browser's pages), --skip-build (test the build already in dist/), --quick.
// The full output of each step is in node_modules/.cache/verify/<step>.log; on CI it is printed as it comes.
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const logs = join(root, "node_modules/.cache/verify");
const TAIL = 40;

let quick = false, skipBuild = false, routes;
const args = process.argv.slice(2).filter((a) => a !== "--");
while (args.length) {
  const a = args.shift();
  if (a === "--quick") quick = true;
  else if (a === "--skip-build") skipBuild = true;
  else if (a === "--routes" && args[0] && !args[0].startsWith("--")) routes = args.shift();
  else if (a.startsWith("--routes=") && a.length > 9) routes = a.slice(9);
  else {
    console.error(`verify: ${a === "--routes" ? "--routes takes a list, such as /plan/,/map/" : `unknown option ${a}`}. Options: --quick, --routes <list>, --skip-build.`);
    process.exit(2);
  }
}

/** The coming Thursday at 5:57 PM Pacific, so the browser pass doesn't depend on the hour it is run. */
function thursdayEvening() {
  const day = new Date(Date.now() + 864e5);
  while (day.getUTCDay() !== 4) day.setUTCDate(day.getUTCDate() + 1);
  const at = (offset) => `${day.toISOString().slice(0, 10)}T17:57:00${offset}`;
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" });
  return ["-07:00", "-08:00"].map(at).find((t) => hour.format(new Date(t)) === "17");
}

const steps = [
  ["build", ["build:e2e"]],
  ["check", ["check"]],
  ["qa:browser", ["qa:browser", "--at", thursdayEvening(), ...(routes ? ["--routes", routes] : []), ...(quick ? [] : ["--no-js"])]],
  ["e2e:core", ["e2e:core"]],
].filter(([name]) => !(skipBuild && name === "build") && !(quick && name === "e2e:core"));

let child;
// Each step has a process group of its own, so a stopped run takes its browsers and servers with it.
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) {
  process.on(signal, () => {
    try { process.kill(-child.pid, "SIGTERM"); } catch { /* it has ended */ }
    process.exit(code);
  });
}

function run(name, command) {
  const path = join(logs, `${name.replace(":", "-")}.log`);
  const log = createWriteStream(path);
  let text = "";
  return new Promise((done) => {
    child = spawn("pnpm", command, { cwd: root, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    const keep = (chunk) => { log.write(chunk); text = (text + chunk).slice(-200_000); if (process.env.CI) process.stdout.write(chunk); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (e) => { keep(String(e)); log.end(); done({ code: 1, text, path }); });
    child.on("close", (code) => { log.end(); done({ code: code ?? 1, text, path }); });
  });
}

mkdirSync(logs, { recursive: true });
const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(1)} s`;
const label = `verify${quick ? ":quick" : ""}`;
const began = Date.now();
for (const [name, command] of steps) {
  const since = Date.now();
  const { code, text, path } = await run(name, command);
  console.log(`${code ? "FAIL" : "ok  "} ${name.padEnd(11)} ${seconds(since).padStart(8)}`);
  if (code) {
    if (!process.env.CI) console.log(`\n${text.trimEnd().split("\n").slice(-TAIL).join("\n")}`);
    console.log(`\n${label}: not green. \`pnpm ${command.join(" ")}\` failed; all of its output: ${relative(process.cwd(), path)}`);
    process.exit(1);
  }
}
console.log(`${label}: ${quick ? "clean" : "green"} in ${seconds(began)}${skipBuild ? " (the build already in dist/)" : ""}`);
