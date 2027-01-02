/**
 * The `system` command, run as a developer runs it. Only a 511 source is safe to run this way: a `url` system without
 * `--zip` would make a real request, since Node 24's `--permission` does not block the network.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { BUILT_SYSTEMS, PLANNED_SYSTEMS } from "../src/core/registry.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/**
 * Runs the script with no environment, and with leave to read only this package and the installed ones. apps/web/.env
 * is out of its reach, so a 511 source has no key and fails before any request, whatever the script does.
 */
const system = (...args: string[]) =>
  spawnSync(process.execPath, ["--permission", `--allow-fs-read=${path("../")}`, `--allow-fs-read=${path("../../../node_modules/")}`, path("../scripts/system.mjs"), ...args], { env: {}, encoding: "utf8" });

it("refuses a system that comes out of the regional download, before looking for the key", () => {
  const { status, stdout, stderr } = system("--system", "bart");
  expect(stderr).toContain("bart is read from the regional download (RG) by the network builder. --zip <path> reads a single-agency zip instead.");
  expect(stderr).not.toContain("ERR_ACCESS_DENIED");
  expect(stdout).toBe("");
  expect(status).toBe(1);
});

it("refuses --zip=<path>, which would otherwise be taken for no path at all", () => {
  // A regional system, so the run makes no request even without the check.
  const { status, stdout, stderr } = system("--system", "bart", "--zip=x");
  expect(stderr).toContain("--zip takes a space, not =: --zip <path>.");
  expect(stdout).toBe("");
  expect(status).toBe(1);
});

it("refuses a system it doesn't know, and lists those it does", () => {
  const { status, stdout, stderr } = system("--system", "nope");
  expect(stderr).toContain("Unknown system nope. Known systems: ");
  for (const { id } of [...BUILT_SYSTEMS, ...PLANNED_SYSTEMS]) expect(stderr).toContain(id);
  expect(stdout).toBe("");
  expect(status).toBe(1);
});
