/** The `system` command, run as a developer runs it. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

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
  expect(stderr).not.toContain("TRANSIT_511_API_KEY");
  expect(stdout).toBe("");
  expect(status).toBe(1);
});
