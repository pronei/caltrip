/** The `system` command, run as a developer runs it. `helpers/run-script.ts` says which runs are safe. */
import { expect, it } from "vitest";
import { BUILT_SYSTEMS, OUTSIDE_SYSTEMS, PLANNED_SYSTEMS } from "../src/core/registry.ts";
import { runScript } from "./helpers/run-script.ts";

const system = (...args: string[]) => runScript("system.mjs", ...args);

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
  for (const { id } of [...BUILT_SYSTEMS, ...OUTSIDE_SYSTEMS, ...PLANNED_SYSTEMS]) expect(stderr).toContain(id);
  expect(stdout).toBe("");
  expect(status).toBe(1);
});
