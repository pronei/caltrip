// `pnpm qa:browser` opens every page the build writes, including the 404 page, which Astro builds as dist/404.html
// rather than dist/404/index.html (#184). It serves dist/ itself, so these tests only need the build, not the preview.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const script = fileURLToPath(new URL("../scripts/qa-browser.mjs", import.meta.url));
const run = (...routes: string[]) => {
  const out = mkdtempSync(join(tmpdir(), "qa-browser-"));
  const r = spawnSync(process.execPath, [script, "--routes", routes.join(","), "--sizes", "390x844", "--themes", "light", "--out", out], { encoding: "utf8" });
  return { code: r.status, text: r.stdout + r.stderr, report: JSON.parse(readFileSync(join(out, "report.json"), "utf8")) as { rows: { route: string; error: string | null; shot: string | null }[] } };
};

test.describe("qa-browser routes", () => {
  test("opens /404 (dist/404.html): axe and a screenshot, not 'not in dist/'", () => {
    const r = run("/404");
    expect(r.text).not.toContain("not in dist/");
    expect(r.report.rows).toMatchObject([{ route: "/404", error: null, shot: expect.stringContaining("404-390-light.png") }]);
    expect(r.code).toBe(0);
  });
  test("still reports a route that is not in dist/", () => {
    const r = run("/no-such-page/");
    expect(r.report.rows[0]).toMatchObject({ error: "not in dist/", shot: null });
    expect(r.code).toBe(1);
  });
});
