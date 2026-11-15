// The script budget (ADR 0002): `script-size.mjs --max` exits 0 when every page is at or under the cap, 1 when one is
// over, 2 when there is nothing to measure. Pages here load one module each; base64 of random bytes gzips to about 3/4 of its length.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(__dirname, "../scripts/script-size.mjs");

/** A built site: one page per entry, each loading a module of `kb` incompressible kilobytes. */
function site(pages: Record<string, number>): string {
  const dist = mkdtempSync(join(tmpdir(), "script-size-"));
  mkdirSync(join(dist, "_astro"));
  for (const [route, kb] of Object.entries(pages)) {
    const name = `${route.replace(/\W/g, "") || "home"}.js`;
    writeFileSync(join(dist, "_astro", name), `var x="${randomBytes(kb * 1024).toString("base64").slice(0, kb * 1024)}";`);
    mkdirSync(join(dist, route), { recursive: true });
    writeFileSync(join(dist, route, "index.html"), `<html><script type="module" src="/_astro/${name}"></script></html>`);
  }
  return dist;
}
function size(dist: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [script, dist, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

describe("script-size.mjs --max", () => {
  it("exits 0 when every page is at or under the cap", () => {
    const r = size(site({ "/": 20, "plan": 40 }), "--max", "70");
    expect(r.code).toBe(0);
    expect(r.out).toContain("2 pages at or under 70 KB gzip");
  });

  it("exits 1 and names the page that is over", () => {
    const r = size(site({ "/": 20, "map": 120 }), "--max", "70");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/1 of 2 pages over 70 KB gzip: \/map\/ \d+\.\d/);
  });

  it("exits 2 when the build has no pages", () => {
    expect(size(mkdtempSync(join(tmpdir(), "script-size-empty-")), "--max", "70").code).toBe(2);
  });

  it("exits 2 when --max has no number", () => {
    expect(size(site({ "/": 1 }), "--max", "lots").code).toBe(2);
  });
});
