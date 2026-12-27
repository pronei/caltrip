// The script budget (ADR 0002) on the build these tests run against, which has PUBLIC_LIVE_URL as the deploy's does
// (#263). The limits are in scripts/script-size.mjs; `pnpm check` holds them too.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const script = fileURLToPath(new URL("../scripts/script-size.mjs", import.meta.url));
const dist = fileURLToPath(new URL("../dist", import.meta.url));

test("every page's first script is within its limit in this build", () => {
  const r = spawnSync(process.execPath, [script, dist, "--check"], { encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);
  expect(r.stdout, "/map/ is in dist").toMatch(/^\/map\/\t/m);
});
