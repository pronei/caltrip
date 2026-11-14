// The script budget gate: exit 0 under the cap, 1 over it, 2 on input it cannot trust (unreadable, empty, truncated).
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(__dirname, "../scripts/script-growth.mjs");
const dir = mkdtempSync(join(tmpdir(), "script-growth-"));
let n = 0;
function file(rows: unknown): string {
  const p = join(dir, `run-${n++}.json`);
  writeFileSync(p, JSON.stringify(rows));
  return p;
}
const page = (route: string, total: number) => ({ route, gzip: { total } });
function gate(before: string, after: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [script, before, after, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

const baseline = [page("/", 1000), page("/ride/101/", 900), page("/ride/102/", 900)];

describe("script-growth.mjs", () => {
  it("exits 0 when every page is under the cap", () => {
    const r = gate(file(baseline), file([page("/", 1500), page("/ride/101/", 1000), page("/ride/102/", 950)]), "--max", "600");
    expect(r.code).toBe(0);
    expect(r.out).toContain("/ride/<n>/");
  });

  it("exits 1 when one page grows past the cap", () => {
    const r = gate(file(baseline), file([page("/", 1700), page("/ride/101/", 1000), page("/ride/102/", 950)]), "--max", "600");
    expect(r.code).toBe(1);
    expect(r.out).toContain("/ (+700)");
  });

  it("counts a page new in the current file at its full size", () => {
    const r = gate(file(baseline), file([...baseline, page("/new/", 700)]), "--max", "600");
    expect(r.code).toBe(1);
  });

  it("exits 2 on an empty current file", () => {
    const r = gate(file(baseline), file([]));
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/no pages/);
  });

  it("exits 2 on an empty baseline", () => {
    expect(gate(file([]), file(baseline)).code).toBe(2);
  });

  it("exits 2 naming a baseline route missing from the current file", () => {
    const r = gate(file(baseline), file([page("/", 1000), page("/ride/101/", 900)]));
    expect(r.code).toBe(2);
    expect(r.out).toContain("/ride/102/");
  });

  it("exits 2 on an unreadable file", () => {
    expect(gate(join(dir, "missing.json"), file(baseline)).code).toBe(2);
  });
});
