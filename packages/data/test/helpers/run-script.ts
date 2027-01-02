/**
 * Runs one of `scripts/` as a developer runs it. Only a run that can at most ask for a 511 source is safe here: a `url`
 * system without `--zip` would make a real request, since Node 24's `--permission` does not block the network.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/**
 * The script has no environment, and leave to read only this package and the installed ones, and to write nothing.
 * apps/web/.env is out of its reach, so a 511 source has no key and fails before any request, whatever the script does;
 * and nothing in `generated/` can change.
 */
export const runScript = (name: string, ...args: string[]) =>
  spawnSync(process.execPath, ["--permission", `--allow-fs-read=${path("../../")}`, `--allow-fs-read=${path("../../../../node_modules/")}`, path(`../../scripts/${name}`), ...args], { env: {}, encoding: "utf8" });
