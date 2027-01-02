/** The `region` command, run as a developer runs it: with no environment, no way to read apps/web/.env, and leave to write only a folder of this test's. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, it } from "vitest";
import type { RegionNetwork } from "../src/core/region.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const out = realpathSync(mkdtempSync(join(tmpdir(), "region-")));
afterAll(() => rmSync(out, { recursive: true }));

// Without --zip a region read from public addresses would make a real request, so every run here has one or is refused first.
const region = (...args: string[]) => {
  const reads = [path("../"), path("../../../node_modules/"), path("../../../tools/map/"), out].map((p) => `--allow-fs-read=${p}`);
  return spawnSync(process.execPath, ["--permission", ...reads, `--allow-fs-write=${out}`, path("../scripts/region.mjs"), ...args], { env: {}, encoding: "utf8" });
};
const zip = path("./fixtures/sacrt/january-2027-cut.zip");

it.each([
  ["no region", [], "Name a region with --region <id>. Regions with data of their own: sac."],
  ["one it doesn't know", ["--region", "nope"], "Unknown region nope. Regions with data of their own: sac."],
  ["the Bay, which 511 feeds and other commands build", ["--region", "bay"], "bay is read from 511: `gtfs` and tools/map's `network` build its files."],
  ["one with nothing built", ["--region", "la", "--zip", zip], "la has no built system yet: see REGIONS in src/core/registry.ts."],
  ["--zip=<path>", ["--region", "sac", "--zip=x"], "--zip takes a space, not =: --zip <path>."],
])("refuses %s, and writes nothing", (_, args, message) => {
  const { status, stdout, stderr } = region(...args);
  expect(stderr.trim()).toBe(message);
  expect(stdout).toBe("");
  expect(status).toBe(1);
});

it("builds both files without a key, says what it built, and leaves them alone when the feed is the same", () => {
  const first = region("--region", "sac", "--zip", zip, "--out", out);
  expect(first.stderr).toBe("");
  expect(first.stdout).toContain("55 stations (49 with two platforms, 6 with one), 55 of 55 on a line, 693 trips, 3 calendars, fares none");
  expect(first.stdout).toContain("changed: first build");
  expect(first.status).toBe(0);
  const network = join(out, "network.json");
  const { about } = JSON.parse(readFileSync(network, "utf8")) as RegionNetwork;
  expect(about.sources[0]).toMatchObject({ url: "https://apps.sacrt.com/gtfs/srtd/google_transit.zip", fetchedAt: statSync(zip).mtime.toISOString() });
  expect(JSON.parse(readFileSync(join(out, "timetable.json"), "utf8"))).toMatchObject({ about });

  const written = statSync(network).mtimeMs;
  const second = region("--region", "sac", "--zip", zip, "--out", out);
  expect(second.stdout).toContain("nothing changed: the files were left as they are");
  expect(statSync(network).mtimeMs).toBe(written);
});
