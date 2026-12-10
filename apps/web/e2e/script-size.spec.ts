// The 70 KB budget (ADR 0002) on the build these tests run against. `pnpm check` holds it on whatever `pnpm build`
// made, and CI's `build` job builds without `PUBLIC_LIVE_URL`; the deploy builds with it, which adds the live client
// and the header's alerts count. The `e2e` job builds with `PUBLIC_LIVE_URL=http://live.test`, so this is where CI
// sees the first script production ships (#263). Locally: `PUBLIC_LIVE_URL=http://live.test pnpm build && pnpm check`.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const script = fileURLToPath(new URL("../scripts/script-size.mjs", import.meta.url));
const dist = fileURLToPath(new URL("../dist", import.meta.url));
const MAX = 70 * 1024;

test("every page's first script is at or under 70 KB gzip in this build", () => {
  const r = spawnSync(process.execPath, [script, dist, "--json"], { encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);
  const rows = JSON.parse(r.stdout) as { route: string; gzip: { total: number } }[];
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.find((p) => p.route === "/map/"), "/map/ is in dist").toBeTruthy();
  expect(rows.filter((p) => p.gzip.total > MAX).map((p) => `${p.route} ${p.gzip.total} B`)).toEqual([]);
});
