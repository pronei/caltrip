// The script budget (ADR 0002): `script-size.mjs --check` exits 0 when every page is within its limit, 1 when one is over
// or holds MapLibre or the schedule JSON in its first script, 2 when there is nothing to measure. Pages here load one
// module each; base64 of random bytes gzips to about 3/4 of its length.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(__dirname, "../scripts/script-size.mjs");

/** A built site: one page per entry, each loading a module of `kb` incompressible kilobytes, with `extra` added to it. */
function site(pages: Record<string, number>, extra = ""): string {
  const dist = mkdtempSync(join(tmpdir(), "script-size-"));
  mkdirSync(join(dist, "_astro"));
  for (const [route, kb] of Object.entries(pages)) {
    const name = `${route.replace(/\W/g, "") || "home"}.js`;
    writeFileSync(join(dist, "_astro", name), `var x="${randomBytes(kb * 1024).toString("base64").slice(0, kb * 1024)}";${extra}`);
    mkdirSync(join(dist, route), { recursive: true });
    writeFileSync(join(dist, route, "index.html"), `<html><script type="module" src="/_astro/${name}"></script></html>`);
  }
  return dist;
}
function size(dist: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [script, dist, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

describe("script-size.mjs --check", () => {
  it("exits 0 when every page is within its limit, map pages having the larger one", () => {
    const r = size(site({ "/": 40, "map": 80, "map/lines": 100 }), "--check");
    expect(r.code).toBe(0);
    expect(r.out).toContain("3 pages in budget");
  });

  it("gives a region's map the map's limit, and its other pages the other one", () => {
    expect(size(site({ "sac": 40, "sac/map": 100, "sac/map/lines": 100 }), "--check").code).toBe(0);
    const r = size(site({ "sac/map": 140, "sac/stations": 80 }), "--check");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/\/sac\/map\/ loads .* the limit for map pages is 90 KB/);
    expect(r.out).toMatch(/\/sac\/stations\/ loads .* the limit for every other page is 45 KB/);
  });

  it("exits 1 and names the page that is over, its size and its limit", () => {
    const r = size(site({ "/": 20, "plan": 80, "map": 80, "map/lines": 140 }), "--check");
    expect(r.code).toBe(1);
    expect(r.out).toContain("2 problem(s) in 4 pages");
    expect(r.out).toMatch(/\/plan\/ loads \d+\.\d KB of script \(gzip\) before any import\(\); the limit for every other page is 45 KB/);
    expect(r.out).toMatch(/\/map\/lines\/ loads \d+\.\d KB .* the limit for map pages is 90 KB/);
  });

  // The text that stands for each is read from the thing itself, so a new version that drops it fails here.
  it("exits 1 when a first script holds MapLibre", () => {
    const css = /maplibregl-canvas-container/.exec(readFileSync(createRequire(import.meta.url).resolve("maplibre-gl/dist/maplibre-gl.mjs"), "utf8"))?.[0];
    const r = size(site({ "map": 1 }, `var c="${css}";`), "--check");
    expect(r.code).toBe(1);
    expect(r.out).toContain("/map/ holds MapLibre in its first script (/_astro/map.js)");
  });

  it("exits 1 when a first script holds the schedule JSON, as an object or as a string to parse", () => {
    const { trains } = JSON.parse(readFileSync(join(__dirname, "../../../packages/data/generated/caltrain.json"), "utf8")) as { trains: { shapeId: string }[] };
    const text = JSON.stringify(trains.slice(0, 2));
    for (const extra of [`var t=${text};`, `var t=${text.replace(/"(\w+)":/g, "$1:")};`, `var t=JSON.parse(${JSON.stringify(text)});`, `var t=JSON.parse(\`${text}\`);`]) {
      const r = size(site({ "/": 1 }, extra), "--check");
      expect(r.code, extra.slice(0, 40)).toBe(1);
      expect(r.out).toContain("/ holds the schedule JSON in its first script");
    }
  });

  it("exits 2 when the build has no pages, or an option isn't one", () => {
    expect(size(mkdtempSync(join(tmpdir(), "script-size-empty-")), "--check").code).toBe(2);
    expect(size(site({ "/": 1 }), "--max", "70").code).toBe(2);
  });
});
